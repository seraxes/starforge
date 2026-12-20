export type ChatConversationKind = 'dm' | 'group'

export type ChatConversationRecord = {
  id: string
  kind: ChatConversationKind
  userLow: string | null
  userHigh: string | null
  title: string
  adminUserId: string
  lastSeq: number
  lastPreview: string
  lastMessageAt: Date | null
  closedAt: Date | null
  createdAt: Date
}

export type ChatMemberRecord = {
  id: string
  conversationId: string
  userId: string
  joinedAt: Date
  leftAt: Date | null
  firstVisibleSeq: number
  lastReadSeq: number
}

export type ChatMessageRecord = {
  id: string
  conversationId: string
  seq: number
  senderId: string
  body: string
  clientKey: string
  deletedAt: Date | null
  createdAt: Date
}

export type ChatRefuseReason =
  | 'refused'
  | 'rate_limited'
  | 'not_member'
  | 'empty'

export type ChatDraftMediaFacts = {
  mime: string
  byteSize: number
  name: string
}

export type ChatPrefRecord = {
  userId: string
  dmPolicy: string
  chatDisabledAt: Date | null
}

export type OpenOrCreateDmInput = {
  actorUserId: string
  otherUserId: string
}

export type OpenOrCreateDmResult =
  | { ok: true; conversation: ChatConversationRecord; created: boolean }
  | { ok: false; reason: 'refused' | 'rate_limited' }

export type SendMessageInput = {
  actorUserId: string
  conversationId: string
  body: string
  clientKey: string
  mediaIds?: readonly string[]
}

export type SendMessageResult =
  | { ok: true; message: ChatMessageRecord; reused: boolean }
  | { ok: false; reason: ChatRefuseReason }

export type ListMessagesInput = {
  actorUserId: string
  conversationId: string
  /** Older page: only seqs below this one. Omit for the latest page. */
  beforeSeq?: number
  /** Page size, clamped to 1–100. Default 50. */
  limit?: number
} & ChatStaffGate

export type ChatMessageWithAttachments = ChatMessageRecord & {
  attachments: ChatAttachmentRecord[]
}

export type ListMessagesResult =
  | {
      ok: true
      messages: ChatMessageWithAttachments[]
      conversation: ChatConversationRecord
      member: ChatMemberRecord
      members: ChatMemberRecord[]
      otherLastReadSeq: number | null
      /** True when older messages inside the member window remain. */
      hasMore: boolean
    }
  | { ok: false; reason: 'not_member' }

export type SetDmPolicyInput = {
  actorUserId: string
  dmPolicy: string
}

export type ChatOwnPrefs = {
  dmPolicy: 'everyone' | 'followers' | 'nobody'
  chatDisabled: boolean
}

export type SetDmPolicyResult =
  | { ok: true; prefs: ChatOwnPrefs }
  | { ok: false; reason: 'refused' | 'rate_limited' }

export type GetOwnChatPrefsResult =
  | { ok: true; prefs: ChatOwnPrefs }
  | { ok: false; reason: 'refused' }

/** Staff write. Sets or clears `chatDisabledAt`. Never opens an inbox. */
export type SetChatDisabledInput = {
  userId: string
  disabled: boolean
} & ChatStaffGate

export type SetChatDisabledResult =
  | { ok: true; userId: string; chatDisabledAt: Date | null }
  | { ok: false; reason: 'refused' }

export type ListChatDisabledInput = {
  userIds: readonly string[]
} & ChatStaffGate

export type ListChatDisabledResult =
  | { ok: true; disabledUserIds: string[] }
  | { ok: false; reason: 'refused' }

export type CreateGroupInput = {
  actorUserId: string
  title: string
}

export type CreateGroupResult =
  | { ok: true; conversation: ChatConversationRecord }
  | { ok: false; reason: 'refused' | 'rate_limited' }

export type RenameGroupInput = {
  actorUserId: string
  conversationId: string
  title: string
}

export type RenameGroupResult =
  | { ok: true; conversation: ChatConversationRecord }
  | { ok: false; reason: 'refused' | 'not_member' | 'rate_limited' }

export type AddGroupMemberInput = {
  actorUserId: string
  conversationId: string
  userId: string
}

export type AddGroupMemberResult =
  | { ok: true; member: ChatMemberRecord }
  | { ok: false; reason: 'refused' | 'not_member' | 'rate_limited' }

export type RemoveGroupMemberInput = {
  actorUserId: string
  conversationId: string
  userId: string
}

export type RemoveGroupMemberResult =
  | { ok: true }
  | { ok: false; reason: 'refused' | 'not_member' | 'rate_limited' }

export type LeaveGroupInput = {
  actorUserId: string
  conversationId: string
}

export type LeaveGroupResult =
  | { ok: true; closed: boolean; adminUserId: string }
  | { ok: false; reason: 'refused' | 'not_member' | 'rate_limited' }

export type ChatInboxRow = {
  conversationId: string
  kind: ChatConversationKind
  title: string
  otherUserId: string | null
  lastPreview: string
  lastMessageAt: Date | null
  unread: number
}

export type ChatStaffGate = {
  isAppAdmin?: boolean
  canManageChat?: boolean
}

export type ListInboxInput = {
  actorUserId: string
  /**
   * When set, must equal actorUserId. Staff flags never open another member's inbox.
   */
  forUserId?: string
} & ChatStaffGate

export type ListInboxResult =
  | { ok: true; rows: ChatInboxRow[] }
  | { ok: false; reason: 'not_member' }

export type MarkReadInput = {
  actorUserId: string
  conversationId: string
  lastReadSeq?: number
}

export type MarkReadResult =
  | { ok: true; lastReadSeq: number; unread: number }
  | { ok: false; reason: 'not_member' }

export type ChatReportRecord = {
  id: string
  reporterId: string
  messageId: string
  reason: string
  status: 'open' | 'resolved'
  snapshot: string
  /** Sender of the reported message. Kept after resolve clears the snapshot. */
  senderId: string
  createdAt: Date
  resolvedAt: Date | null
}

export type ChatAttachmentRecord = {
  id: string
  messageId: string
  mediaId: string
  mime: string
  byteSize: number
  name: string
}

export type ReportMessageInput = {
  actorUserId: string
  messageId: string
  reason: string
}

export type ReportMessageResult =
  | { ok: true; report: ChatReportRecord }
  | { ok: false; reason: 'refused' | 'not_member' | 'rate_limited' }

export type TombstoneMessageInput = {
  actorUserId: string
  messageId: string
} & ChatStaffGate

export type TombstoneMessageResult =
  | { ok: true; message: ChatMessageRecord }
  | { ok: false; reason: 'refused' | 'not_member' }

export type ListChatReportsInput = ChatStaffGate & {
  limit?: number
}

export type ListChatReportsResult =
  | { ok: true; reports: ChatReportRecord[] }
  | { ok: false; reason: 'refused' }

export type ResolveChatReportInput = {
  reportId: string
  status: 'open' | 'resolved'
} & ChatStaffGate

export type ResolveChatReportResult =
  | { ok: true; report: ChatReportRecord }
  | { ok: false; reason: 'refused' }

export type ChatPublishPayload = {
  conversationId: string
  messageId: string
  seq: number
  senderId: string
  kind: ChatConversationKind
}

export type ChatTx = {
  findDm: (low: string, high: string) => Promise<ChatConversationRecord | null>
  findConversation: (id: string) => Promise<ChatConversationRecord | null>
  lockConversation: (id: string) => Promise<ChatConversationRecord | null>
  insertConversation: (row: ChatConversationRecord) => Promise<'ok' | 'conflict'>
  updateConversation: (row: ChatConversationRecord) => Promise<void>
  insertMember: (row: ChatMemberRecord) => Promise<void>
  updateMember: (row: ChatMemberRecord) => Promise<void>
  findMember: (
    conversationId: string,
    userId: string,
  ) => Promise<ChatMemberRecord | null>
  listActiveMemberUserIds: (conversationId: string) => Promise<string[]>
  findMessageByClientKey: (
    conversationId: string,
    senderId: string,
    clientKey: string,
  ) => Promise<ChatMessageRecord | null>
  bumpLastSeq: (
    conversationId: string,
    preview: string,
    at: Date,
  ) => Promise<number>
  insertMessage: (row: ChatMessageRecord) => Promise<'ok' | 'conflict'>
  /**
   * Seq ascending, inside the window. With `page`, the newest `limit` rows
   * below `beforeSeq` (or the tip), still returned ascending.
   */
  listVisibleMessages: (
    conversationId: string,
    firstVisibleSeq: number,
    page?: { beforeSeq?: number; limit: number },
  ) => Promise<ChatMessageRecord[]>
  listMembershipsForUser: (userId: string) => Promise<ChatMemberRecord[]>
  listActiveMembers: (conversationId: string) => Promise<ChatMemberRecord[]>
  listTombstoneSeqs: (
    conversationId: string,
    firstVisibleSeq: number,
  ) => Promise<number[]>
  updateLastReadSeq: (
    conversationId: string,
    userId: string,
    lastReadSeq: number,
  ) => Promise<void>
  findMessage: (id: string) => Promise<ChatMessageRecord | null>
  listConversationMessages: (
    conversationId: string,
  ) => Promise<ChatMessageRecord[]>
  tombstoneMessage: (id: string, deletedAt: Date) => Promise<ChatMessageRecord | null>
  updateLastPreview: (conversationId: string, preview: string) => Promise<void>
  /** `conflict` when this reporter already has an open report on that message. */
  insertReport: (row: ChatReportRecord) => Promise<'ok' | 'conflict'>
  findReport: (id: string) => Promise<ChatReportRecord | null>
  listReports: (limit?: number) => Promise<ChatReportRecord[]>
  hasReportForSender: (userId: string) => Promise<boolean>
  hasOpenReportForMessage: (messageId: string) => Promise<boolean>
  hasOpenReportBy: (reporterId: string, messageId: string) => Promise<boolean>
  updateReport: (row: ChatReportRecord) => Promise<void>
  findPrefs: (userId: string) => Promise<ChatPrefRecord | null>
  upsertPrefs: (row: ChatPrefRecord) => Promise<void>
  listDisabledUserIds: (userIds: readonly string[]) => Promise<string[]>
  /** Held until the transaction ends. Bind and the draft sweep share it. */
  lockMediaBind: (mediaId: string) => Promise<void>
  insertAttachment: (row: ChatAttachmentRecord) => Promise<'ok' | 'conflict'>
  listAttachmentsForMessages: (
    messageIds: readonly string[],
  ) => Promise<ChatAttachmentRecord[]>
  findAttachmentByMediaId: (
    mediaId: string,
  ) => Promise<ChatAttachmentRecord | null>
  listBoundMediaIds: (mediaIds: readonly string[]) => Promise<string[]>
}

export type ChatRuntime = {
  newId: (prefix: string) => string
  now: () => Date
  withTx: <T>(fn: (tx: ChatTx) => Promise<T>) => Promise<T>
  publish: (
    channel: string,
    type: string,
    payload: ChatPublishPayload,
  ) => Promise<void>
  consume?: (
    key: string,
    options: { limit: number; windowSec: number },
  ) => Promise<boolean>
  isSocialEnabled?: () => Promise<boolean>
  areBlocked?: (userIdA: string, userIdB: string) => Promise<boolean>
  findFollow?: (followerUserId: string, followeeUserId: string) => Promise<boolean>
  createDailyCap?: () => Promise<number>
  groupCap?: () => Promise<number>
  isMediaEnabled?: () => Promise<boolean>
  findChatDraftMedia?: (
    userId: string,
    mediaId: string,
  ) => Promise<ChatDraftMediaFacts | null>
  /** This member’s owned media rows with their owner context. */
  listOwnMediaContexts?: (
    userId: string,
  ) => Promise<{ mediaId: string; context: string }[]>
  /** False when the account row is gone. Omitted means the check is skipped. */
  userExists?: (userId: string) => Promise<boolean>
  /** After a successful bind, rewrite the Media owner context. */
  markChatMediaBound?: (mediaId: string) => Promise<void>
  /** Delete one Chat file through the Media door. */
  removeMedia?: (mediaId: string) => Promise<void>
}

export type ListChatDraftLibraryResult =
  | { ok: true; mediaIds: string[] }
  | { ok: false; reason: 'refused' }
