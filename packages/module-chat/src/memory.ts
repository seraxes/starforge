/**
 * In-memory Chat tables for unit tests. Same engine as the Postgres store.
 */

import { randomUUID } from 'node:crypto'

import {
  addGroupMemberWith,
  createGroupWith,
  getOwnChatPrefsWith,
  leaveGroupWith,
  listChatDisabledWith,
  listChatDraftLibraryWith,
  listChatReportsWith,
  listInboxWith,
  listMessagesWith,
  markReadWith,
  openOrCreateDmWith,
  removeGroupMemberWith,
  renameGroupWith,
  reportMessageWith,
  resolveChatReportWith,
  sendMessageWith,
  setChatDisabledWith,
  setDmPolicyWith,
  sweepChatDraftsWith,
  tombstoneMessageWith,
} from './engine'
import {
  CHAT_BOUND_CONTEXT,
  CHAT_DRAFT_CONTEXT,
  decideChatDraftMediaServe,
  decideChatMediaServe,
  isActiveMember,
  seqVisible,
} from './rules'
import type {
  ChatAttachmentRecord,
  ChatConversationRecord,
  ChatDraftMediaFacts,
  ChatMemberRecord,
  ChatMessageRecord,
  ChatPrefRecord,
  ChatPublishPayload,
  ChatReportRecord,
  ChatRuntime,
  ChatTx,
  AddGroupMemberInput,
  AddGroupMemberResult,
  CreateGroupInput,
  CreateGroupResult,
  GetOwnChatPrefsResult,
  LeaveGroupInput,
  LeaveGroupResult,
  ListChatDisabledInput,
  ListChatDisabledResult,
  ListChatDraftLibraryResult,
  ListChatReportsInput,
  ListChatReportsResult,
  SetChatDisabledInput,
  SetChatDisabledResult,
  SetDmPolicyInput,
  SetDmPolicyResult,
  ListInboxInput,
  ListInboxResult,
  ListMessagesInput,
  ListMessagesResult,
  MarkReadInput,
  MarkReadResult,
  OpenOrCreateDmInput,
  OpenOrCreateDmResult,
  RemoveGroupMemberInput,
  RemoveGroupMemberResult,
  RenameGroupInput,
  RenameGroupResult,
  ReportMessageInput,
  ReportMessageResult,
  ResolveChatReportInput,
  ResolveChatReportResult,
  SendMessageInput,
  SendMessageResult,
  TombstoneMessageInput,
  TombstoneMessageResult,
} from './types'

export type ChatPublishedEvent = {
  channel: string
  type: string
  payload: ChatPublishPayload
}

function pairKey(low: string, high: string): string {
  return `${low}\0${high}`
}

function memberKey(conversationId: string, userId: string): string {
  return `${conversationId}\0${userId}`
}

function clientKeyOf(conversationId: string, senderId: string, clientKey: string): string {
  return `${conversationId}\0${senderId}\0${clientKey}`
}

export function createChatMemory(opts?: {
  newId?: (prefix: string) => string
  now?: () => Date
  publishFails?: boolean
  consume?: ChatRuntime['consume']
  isSocialEnabled?: ChatRuntime['isSocialEnabled']
  areBlocked?: ChatRuntime['areBlocked']
  findFollow?: ChatRuntime['findFollow']
  createDailyCap?: ChatRuntime['createDailyCap']
  groupCap?: ChatRuntime['groupCap']
  isMediaEnabled?: ChatRuntime['isMediaEnabled']
  userExists?: ChatRuntime['userExists']
}): {
  openOrCreateDm: (input: OpenOrCreateDmInput) => Promise<OpenOrCreateDmResult>
  sendMessage: (input: SendMessageInput) => Promise<SendMessageResult>
  listMessages: (input: ListMessagesInput) => Promise<ListMessagesResult>
  listInbox: (input: ListInboxInput) => Promise<ListInboxResult>
  markRead: (input: MarkReadInput) => Promise<MarkReadResult>
  reportMessage: (input: ReportMessageInput) => Promise<ReportMessageResult>
  tombstoneMessage: (input: TombstoneMessageInput) => Promise<TombstoneMessageResult>
  listChatReports: (input: ListChatReportsInput) => Promise<ListChatReportsResult>
  resolveChatReport: (input: ResolveChatReportInput) => Promise<ResolveChatReportResult>
  createGroup: (input: CreateGroupInput) => Promise<CreateGroupResult>
  renameGroup: (input: RenameGroupInput) => Promise<RenameGroupResult>
  addGroupMember: (input: AddGroupMemberInput) => Promise<AddGroupMemberResult>
  removeGroupMember: (input: RemoveGroupMemberInput) => Promise<RemoveGroupMemberResult>
  leaveGroup: (input: LeaveGroupInput) => Promise<LeaveGroupResult>
  setDmPolicy: (input: SetDmPolicyInput) => Promise<SetDmPolicyResult>
  getOwnChatPrefs: (input: { actorUserId: string }) => Promise<GetOwnChatPrefsResult>
  setChatDisabled: (input: SetChatDisabledInput) => Promise<SetChatDisabledResult>
  listChatDisabled: (input: ListChatDisabledInput) => Promise<ListChatDisabledResult>
  listChatDraftLibrary: (input: { actorUserId: string }) => Promise<ListChatDraftLibraryResult>
  /** Runs the shared draft sweep. `removeMedia` defaults to dropping the draft. */
  sweepDrafts: (
    now: Date,
    removeMedia?: (mediaId: string) => Promise<void>,
  ) => Promise<{ deleted: number }>
  hasDraft: (mediaId: string) => boolean
  dropDraft: (mediaId: string) => void
  /** The nth draft lookup from now waits until the returned release runs. */
  holdDraftLookup: (nth: number) => () => void
  prefs: (userId: string) => ChatPrefRecord | null
  memberCount: (conversationId: string) => number
  conversation: (id: string) => ChatConversationRecord | null
  member: (conversationId: string, userId: string) => ChatMemberRecord | null
  message: (id: string) => ChatMessageRecord | null
  report: (id: string) => ChatReportRecord | null
  reportCount: () => number
  findBySeq: (conversationId: string, seq: number) => ChatMessageRecord | null
  setLastSeq: (conversationId: string, lastSeq: number) => void
  setLastReadSeq: (conversationId: string, userId: string, lastReadSeq: number) => void
  tombstone: (conversationId: string, seq: number) => void
  leave: (conversationId: string, userId: string) => void
  setFirstVisibleSeq: (conversationId: string, userId: string, firstVisibleSeq: number) => void
  insertGroup: (input: {
    title: string
    adminUserId: string
    memberUserIds: readonly string[]
  }) => ChatConversationRecord
  setPrefs: (row: ChatPrefRecord) => void
  messageCount: () => number
  attachmentCount: () => number
  attachmentsFor: (messageId: string) => ChatAttachmentRecord[]
  recordDraft: (
    userId: string,
    mediaId: string,
    facts?: Partial<ChatDraftMediaFacts & { context: string; createdAt: Date }>,
  ) => void
  decideChatMediaServeAccess: (input: {
    mediaId: string
    viewerUserId: string | null
  }) => Promise<
    | { bound: false }
    | { bound: true; allow: false }
    | { bound: true; allow: true }
  >
  published: () => ChatPublishedEvent[]
} {
  const conversations = new Map<string, ChatConversationRecord>()
  const dmIndex = new Map<string, string>()
  const members = new Map<string, ChatMemberRecord>()
  const messages = new Map<string, ChatMessageRecord>()
  const reports = new Map<string, ChatReportRecord>()
  const prefs = new Map<string, ChatPrefRecord>()
  const attachments = new Map<string, ChatAttachmentRecord>()
  const attachmentByMedia = new Map<string, string>()
  const drafts = new Map<
    string,
    ChatDraftMediaFacts & { userId: string; context: string; createdAt: Date }
  >()
  const bindLocks = new Map<string, Promise<void>>()
  let draftLookups = 0
  const heldLookups = new Map<number, Promise<void>>()
  const seqIndex = new Map<string, string>()
  const clientIndex = new Map<string, string>()
  const events: ChatPublishedEvent[] = []
  let seq = 0
  const newId =
    opts?.newId ??
    ((prefix: string) => {
      seq += 1
      return `${prefix}_${seq}_${randomUUID().replace(/-/g, '').slice(0, 8)}`
    })
  const now = opts?.now ?? (() => new Date())

  const tx: ChatTx = {
    async findDm(low, high) {
      const id = dmIndex.get(pairKey(low, high))
      return id ? (conversations.get(id) ?? null) : null
    },
    async findConversation(id) {
      return conversations.get(id) ?? null
    },
    async lockConversation(id) {
      return conversations.get(id) ?? null
    },
    async insertConversation(row) {
      if (row.userLow && row.userHigh && dmIndex.has(pairKey(row.userLow, row.userHigh))) {
        return 'conflict'
      }
      conversations.set(row.id, { ...row })
      if (row.userLow && row.userHigh) dmIndex.set(pairKey(row.userLow, row.userHigh), row.id)
      return 'ok'
    },
    async updateConversation(row) {
      conversations.set(row.id, { ...row })
    },
    async insertMember(row) {
      members.set(memberKey(row.conversationId, row.userId), { ...row })
    },
    async updateMember(row) {
      members.set(memberKey(row.conversationId, row.userId), { ...row })
    },
    async findMember(conversationId, userId) {
      return members.get(memberKey(conversationId, userId)) ?? null
    },
    async listActiveMemberUserIds(conversationId) {
      const out: string[] = []
      for (const row of members.values()) {
        if (row.conversationId !== conversationId) continue
        if (!isActiveMember(row.leftAt)) continue
        out.push(row.userId)
      }
      return out
    },
    async findMessageByClientKey(conversationId, senderId, clientKey) {
      const id = clientIndex.get(clientKeyOf(conversationId, senderId, clientKey))
      return id ? (messages.get(id) ?? null) : null
    },
    async bumpLastSeq(conversationId, preview, at) {
      const current = conversations.get(conversationId)
      if (!current) throw new Error('chat conversation missing')
      const next = current.lastSeq + 1
      conversations.set(conversationId, {
        ...current,
        lastSeq: next,
        lastPreview: preview,
        lastMessageAt: at,
      })
      return next
    },
    async insertMessage(row) {
      const seqKey = `${row.conversationId}\0${row.seq}`
      const key = clientKeyOf(row.conversationId, row.senderId, row.clientKey)
      if (seqIndex.has(seqKey) || clientIndex.has(key)) return 'conflict'
      messages.set(row.id, { ...row })
      seqIndex.set(seqKey, row.id)
      clientIndex.set(key, row.id)
      return 'ok'
    },
    async listVisibleMessages(conversationId, firstVisibleSeq, page) {
      const rows = [...messages.values()]
        .filter(
          (row) =>
            row.conversationId === conversationId &&
            seqVisible(row.seq, firstVisibleSeq) &&
            (page?.beforeSeq == null || row.seq < page.beforeSeq),
        )
        .sort((a, b) => a.seq - b.seq)
      if (!page) return rows
      return rows.slice(Math.max(0, rows.length - page.limit))
    },
    async listMembershipsForUser(userId) {
      return [...members.values()].filter((row) => row.userId === userId)
    },
    async listActiveMembers(conversationId) {
      return [...members.values()].filter(
        (row) =>
          row.conversationId === conversationId && isActiveMember(row.leftAt),
      )
    },
    async listTombstoneSeqs(conversationId, firstVisibleSeq) {
      return [...messages.values()]
        .filter(
          (row) =>
            row.conversationId === conversationId &&
            row.deletedAt != null &&
            seqVisible(row.seq, firstVisibleSeq),
        )
        .map((row) => row.seq)
    },
    async updateLastReadSeq(conversationId, userId, lastReadSeq) {
      const key = memberKey(conversationId, userId)
      const current = members.get(key)
      if (!current) return
      members.set(key, { ...current, lastReadSeq })
    },
    async findMessage(id) {
      return messages.get(id) ?? null
    },
    async listConversationMessages(conversationId) {
      return [...messages.values()]
        .filter((row) => row.conversationId === conversationId)
        .sort((a, b) => a.seq - b.seq)
    },
    async tombstoneMessage(id, deletedAt) {
      const current = messages.get(id)
      if (!current) return null
      const next = { ...current, body: '', deletedAt }
      messages.set(id, next)
      return next
    },
    async updateLastPreview(conversationId, preview) {
      const current = conversations.get(conversationId)
      if (!current) return
      conversations.set(conversationId, { ...current, lastPreview: preview })
    },
    async insertReport(row) {
      const duplicate = [...reports.values()].some(
        (existing) =>
          existing.status === 'open' &&
          existing.reporterId === row.reporterId &&
          existing.messageId === row.messageId,
      )
      if (duplicate && row.status === 'open') return 'conflict'
      reports.set(row.id, { ...row })
      return 'ok'
    },
    async hasOpenReportBy(reporterId, messageId) {
      return [...reports.values()].some(
        (row) =>
          row.status === 'open' && row.reporterId === reporterId && row.messageId === messageId,
      )
    },
    async findReport(id) {
      return reports.get(id) ?? null
    },
    async listReports(limit) {
      const rows = [...reports.values()].sort(
        (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
      )
      return limit ? rows.slice(0, limit) : rows
    },
    async hasReportForSender(userId) {
      return [...reports.values()].some((row) => row.senderId === userId)
    },
    async hasOpenReportForMessage(messageId) {
      return [...reports.values()].some(
        (row) => row.messageId === messageId && row.status === 'open',
      )
    },
    async updateReport(row) {
      reports.set(row.id, { ...row })
    },
    async findPrefs(userId) {
      return prefs.get(userId) ?? null
    },
    async upsertPrefs(row) {
      prefs.set(row.userId, { ...row })
    },
    async listDisabledUserIds(userIds) {
      return userIds.filter((id) => Boolean(prefs.get(id)?.chatDisabledAt))
    },
    async lockMediaBind() {
      throw new Error('lockMediaBind runs inside withTx')
    },
    async insertAttachment(row) {
      if (attachmentByMedia.has(row.mediaId)) return 'conflict'
      attachments.set(row.id, { ...row })
      attachmentByMedia.set(row.mediaId, row.id)
      return 'ok'
    },
    async listAttachmentsForMessages(messageIds) {
      const ids = new Set(messageIds)
      return [...attachments.values()].filter((row) => ids.has(row.messageId))
    },
    async findAttachmentByMediaId(mediaId) {
      const id = attachmentByMedia.get(mediaId)
      return id ? (attachments.get(id) ?? null) : null
    },
    async listBoundMediaIds(mediaIds) {
      return mediaIds.filter((id) => attachmentByMedia.has(id))
    },
  }

  const runtime: ChatRuntime = {
    newId,
    now,
    consume: opts?.consume,
    isSocialEnabled: opts?.isSocialEnabled,
    areBlocked: opts?.areBlocked,
    findFollow: opts?.findFollow,
    createDailyCap: opts?.createDailyCap,
    groupCap: opts?.groupCap,
    isMediaEnabled: opts?.isMediaEnabled ?? (async () => true),
    async findChatDraftMedia(userId, mediaId) {
      draftLookups += 1
      const held = heldLookups.get(draftLookups)
      if (held) await held
      const row = drafts.get(mediaId)
      if (!row || row.userId !== userId || row.context !== CHAT_DRAFT_CONTEXT) return null
      return { mime: row.mime, byteSize: row.byteSize, name: row.name }
    },
    async listOwnMediaContexts(userId) {
      return [...drafts.entries()]
        .filter(([, row]) => row.userId === userId)
        .map(([mediaId, row]) => ({ mediaId, context: row.context }))
    },
    userExists: opts?.userExists ?? (async () => true),
    async markChatMediaBound(mediaId) {
      const row = drafts.get(mediaId)
      if (row) drafts.set(mediaId, { ...row, context: CHAT_BOUND_CONTEXT })
    },
    async removeMedia(mediaId) {
      drafts.delete(mediaId)
    },
    async withTx(fn) {
      const releases: Array<() => void> = []
      const scoped: ChatTx = {
        ...tx,
        async lockMediaBind(mediaId) {
          const previous = bindLocks.get(mediaId) ?? Promise.resolve()
          let release: () => void = () => {}
          const mine = new Promise<void>((resolve) => {
            release = resolve
          })
          bindLocks.set(
            mediaId,
            previous.then(() => mine),
          )
          await previous
          releases.push(release)
        },
      }
      try {
        return await fn(scoped)
      } finally {
        for (const release of releases) release()
      }
    },
    async publish(channel, type, payload) {
      if (opts?.publishFails) throw new Error('publish failed')
      events.push({ channel, type, payload })
    },
  }

  return {
    openOrCreateDm: (input) => openOrCreateDmWith(runtime, input),
    sendMessage: (input) => sendMessageWith(runtime, input),
    listMessages: (input) => listMessagesWith(runtime, input),
    listInbox: (input) => listInboxWith(runtime, input),
    markRead: (input) => markReadWith(runtime, input),
    reportMessage: (input) => reportMessageWith(runtime, input),
    tombstoneMessage: (input) => tombstoneMessageWith(runtime, input),
    listChatReports: (input) => listChatReportsWith(runtime, input),
    resolveChatReport: (input) => resolveChatReportWith(runtime, input),
    createGroup: (input) => createGroupWith(runtime, input),
    renameGroup: (input) => renameGroupWith(runtime, input),
    addGroupMember: (input) => addGroupMemberWith(runtime, input),
    removeGroupMember: (input) => removeGroupMemberWith(runtime, input),
    leaveGroup: (input) => leaveGroupWith(runtime, input),
    setDmPolicy: (input) => setDmPolicyWith(runtime, input),
    getOwnChatPrefs: (input) => getOwnChatPrefsWith(runtime, input),
    setChatDisabled: (input) => setChatDisabledWith(runtime, input),
    listChatDisabled: (input) => listChatDisabledWith(runtime, input),
    listChatDraftLibrary: (input) => listChatDraftLibraryWith(runtime, input),
    sweepDrafts: (at, removeMedia) =>
      sweepChatDraftsWith(runtime, {
        drafts: [...drafts.entries()]
          .filter(([, row]) => row.context === CHAT_DRAFT_CONTEXT)
          .map(([mediaId, row]) => ({ mediaId, createdAt: row.createdAt })),
        now: at,
        removeMedia:
          removeMedia ??
          (async (mediaId) => {
            drafts.delete(mediaId)
          }),
      }),
    hasDraft: (mediaId) => drafts.has(mediaId),
    dropDraft: (mediaId) => {
      drafts.delete(mediaId)
    },
    holdDraftLookup: (nth) => {
      let release: () => void = () => {}
      heldLookups.set(
        draftLookups + nth,
        new Promise<void>((resolve) => {
          release = resolve
        }),
      )
      return () => release()
    },
    prefs: (userId) => prefs.get(userId) ?? null,
    memberCount: (conversationId) =>
      [...members.values()].filter(
        (row) =>
          row.conversationId === conversationId && isActiveMember(row.leftAt),
      ).length,
    conversation: (id) => conversations.get(id) ?? null,
    message: (id) => messages.get(id) ?? null,
    report: (id) => reports.get(id) ?? null,
    reportCount: () => reports.size,
    member: (conversationId, userId) =>
      members.get(memberKey(conversationId, userId)) ?? null,
    setLastSeq: (conversationId, lastSeq) => {
      const current = conversations.get(conversationId)
      if (!current) return
      conversations.set(conversationId, { ...current, lastSeq })
    },
    setLastReadSeq: (conversationId, userId, lastReadSeq) => {
      const key = memberKey(conversationId, userId)
      const current = members.get(key)
      if (!current) return
      members.set(key, { ...current, lastReadSeq })
    },
    tombstone: (conversationId, seq) => {
      for (const [id, row] of messages) {
        if (row.conversationId !== conversationId || row.seq !== seq) continue
        messages.set(id, { ...row, body: '', deletedAt: now() })
      }
    },
    findBySeq: (conversationId: string, seq: number) =>
      [...messages.values()].find(
        (row) => row.conversationId === conversationId && row.seq === seq,
      ) ?? null,
    insertGroup: ({ title, adminUserId, memberUserIds }) => {
      const createdAt = now()
      const conversation: ChatConversationRecord = {
        id: newId('cht'),
        kind: 'group',
        userLow: null,
        userHigh: null,
        title,
        adminUserId,
        lastSeq: 0,
        lastPreview: '',
        lastMessageAt: null,
        closedAt: null,
        createdAt,
      }
      conversations.set(conversation.id, conversation)
      for (const userId of memberUserIds) {
        members.set(memberKey(conversation.id, userId), {
          id: newId('chm'),
          conversationId: conversation.id,
          userId,
          joinedAt: createdAt,
          leftAt: null,
          firstVisibleSeq: 1,
          lastReadSeq: 0,
        })
      }
      return conversation
    },
    leave: (conversationId, userId) => {
      const key = memberKey(conversationId, userId)
      const current = members.get(key)
      if (!current) return
      members.set(key, { ...current, leftAt: now() })
    },
    setFirstVisibleSeq: (conversationId, userId, firstVisibleSeq) => {
      const key = memberKey(conversationId, userId)
      const current = members.get(key)
      if (!current) return
      members.set(key, { ...current, firstVisibleSeq })
    },
    setPrefs: (row) => {
      prefs.set(row.userId, { ...row })
    },
    messageCount: () => messages.size,
    attachmentCount: () => attachments.size,
    attachmentsFor: (messageId) =>
      [...attachments.values()].filter((row) => row.messageId === messageId),
    recordDraft: (userId, mediaId, facts) => {
      drafts.set(mediaId, {
        userId,
        mime: facts?.mime ?? 'image/png',
        byteSize: facts?.byteSize ?? 12,
        name: facts?.name ?? 'photo.png',
        context: facts?.context ?? CHAT_DRAFT_CONTEXT,
        createdAt: facts?.createdAt ?? now(),
      })
    },
    async decideChatMediaServeAccess({ mediaId, viewerUserId }) {
      const id = mediaId.trim()
      const attachmentId = attachmentByMedia.get(id)
      const attachment = attachmentId ? attachments.get(attachmentId) : null
      if (attachment) {
        const message = messages.get(attachment.messageId)
        if (!message) return { bound: true, allow: false }
        const viewer = viewerUserId?.trim() || ''
        const member = viewer
          ? members.get(memberKey(message.conversationId, viewer))
          : null
        return decideChatMediaServe({
          bound: true,
          viewerUserId: viewer || null,
          member: Boolean(member && isActiveMember(member.leftAt)),
          tombstoned: message.deletedAt != null,
          seq: message.seq,
          firstVisibleSeq: member?.firstVisibleSeq ?? 1,
        })
      }
      const draft = drafts.get(id)
      if (draft?.context === 'chat-bound') return { bound: true, allow: false }
      if (!draft || draft.context !== CHAT_DRAFT_CONTEXT) return { bound: false }
      return decideChatDraftMediaServe({
        chatEnabled: true,
        ownerUserId: draft.userId,
        viewerUserId,
      })
    },
    published: () => [...events],
  }
}
