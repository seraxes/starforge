/**
 * product:chat account doors — export / hide / purge.
 *
 * Core calls these through `loadModuleDoor('chat-api-server')`.
 * Hide keeps every registered table’s rows. Purge runs only when Core asks
 * after retention + final approval. This pack does not own the one-year clock.
 * A staff account is refused by the member hide flow (`staff_account`).
 *
 * Public absence while retained uses Core `sf_users.hiddenAt`.
 */

import {
  isActiveMember,
  parseChatReportSnapshot,
  purgeGroupOutcome,
  snapshotIncludesUser,
} from './rules'
import type {
  ChatAttachmentRecord,
  ChatConversationRecord,
  ChatMemberRecord,
  ChatMessageRecord,
  ChatReportRecord,
} from './types'

/** Every `sf_chat_*` table must appear here with export, hide, and purge. */
export const CHAT_ACCOUNT_TABLE_NAMES = [
  'sf_chat_conversations',
  'sf_chat_members',
  'sf_chat_messages',
  'sf_chat_prefs',
  'sf_chat_reports',
  'sf_chat_attachments',
] as const

export type ChatAccountTableName = (typeof CHAT_ACCOUNT_TABLE_NAMES)[number]

export type AccountConversationRow = ChatConversationRecord
export type AccountMemberRow = ChatMemberRecord
export type AccountMessageRow = ChatMessageRecord
export type AccountPrefRow = {
  userId: string
  dmPolicy: string
  chatDisabledAt: Date | null
}
export type AccountReportRow = ChatReportRecord
export type AccountAttachmentRow = ChatAttachmentRecord

export type ChatAccountBag = {
  conversations: Map<string, AccountConversationRow>
  members: Map<string, AccountMemberRow>
  messages: Map<string, AccountMessageRow>
  prefs: Map<string, AccountPrefRow>
  reports: Map<string, AccountReportRow>
  attachments: Map<string, AccountAttachmentRow>
}

export type ChatAccountTableHandlers = {
  table: ChatAccountTableName
  exportRows: (bag: ChatAccountBag, userId: string) => unknown[]
  /** Must keep rows. */
  hide: (bag: ChatAccountBag, userId: string, now: Date) => void
  /** Hard-delete or anonymize this user’s rows. */
  purge: (bag: ChatAccountBag, userId: string) => void
}

export type AccountDoorRefuseReason =
  | 'invalid'
  | 'disabled'
  | 'staff_account'
  | 'not_found'

export type AccountHideResult =
  | { ok: true; purged: false }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountPurgeResult =
  | { ok: true; purged: true }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountExportPayload = {
  exportedAt: string
  userId: string
  tables: Record<ChatAccountTableName, unknown[]>
}

/** Parse `pgTable('sf_chat_…')` names from Chat schema.ts source text. */
export function listSfChatTablesFromSchemaSource(source: string): string[] {
  const found = new Set<string>()
  for (const match of source.matchAll(
    /pgTable\(\s*['"](sf_chat_[a-z0-9_]+)['"]/g,
  )) {
    const name = match[1]
    if (name) found.add(name)
  }
  return [...found].sort()
}

export function listRegisteredChatAccountTables(): ChatAccountTableName[] {
  return [...CHAT_ACCOUNT_TABLE_NAMES]
}

function emptyBag(): ChatAccountBag {
  return {
    conversations: new Map(),
    members: new Map(),
    messages: new Map(),
    prefs: new Map(),
    reports: new Map(),
    attachments: new Map(),
  }
}

function reportIncludesUser(row: AccountReportRow, userId: string): boolean {
  if (row.reporterId === userId) return true
  return snapshotIncludesUser(parseChatReportSnapshot(row.snapshot), userId)
}

function messageIdsSentBy(bag: ChatAccountBag, userId: string): Set<string> {
  const ids = new Set<string>()
  for (const row of bag.messages.values()) {
    if (row.senderId === userId) ids.add(row.id)
  }
  return ids
}

/** Registry: one entry per `sf_chat_*` table with export / hide / purge. */
export const CHAT_ACCOUNT_REGISTRY: readonly ChatAccountTableHandlers[] = [
  {
    table: 'sf_chat_conversations',
    exportRows: (bag, userId) => {
      const ids = new Set(
        [...bag.members.values()]
          .filter((row) => row.userId === userId)
          .map((row) => row.conversationId),
      )
      return [...bag.conversations.values()].filter((row) => ids.has(row.id))
    },
    hide: () => {
      /* keep rows — public absence uses Core sf_users.hiddenAt */
    },
    purge: (bag, userId) => {
      /* rows stay; a group they ran gets the next admin or closes */
      for (const conversation of bag.conversations.values()) {
        if (conversation.kind !== 'group' || conversation.closedAt) continue
        const active = [...bag.members.values()].filter(
          (row) => row.conversationId === conversation.id && isActiveMember(row.leftAt),
        )
        const wasMember = active.some((row) => row.userId === userId)
        if (!wasMember && conversation.adminUserId !== userId) continue
        const outcome = purgeGroupOutcome({
          adminUserId: conversation.adminUserId,
          purgedUserId: userId,
          remaining: active,
        })
        bag.conversations.set(conversation.id, {
          ...conversation,
          adminUserId: outcome.adminUserId,
          closedAt: outcome.closed ? (conversation.closedAt ?? new Date()) : null,
        })
      }
    },
  },
  {
    table: 'sf_chat_members',
    exportRows: (bag, userId) =>
      [...bag.members.values()].filter((row) => row.userId === userId),
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.members) {
        if (row.userId === userId) bag.members.delete(id)
      }
    },
  },
  {
    table: 'sf_chat_messages',
    exportRows: (bag, userId) =>
      [...bag.messages.values()].filter((row) => row.senderId === userId),
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.messages) {
        if (row.senderId !== userId) continue
        bag.messages.set(id, { ...row, senderId: '' })
      }
    },
  },
  {
    table: 'sf_chat_prefs',
    exportRows: (bag, userId) => {
      const row = bag.prefs.get(userId)
      return row ? [row] : []
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      bag.prefs.delete(userId)
    },
  },
  {
    table: 'sf_chat_reports',
    exportRows: (bag, userId) =>
      [...bag.reports.values()].filter((row) => reportIncludesUser(row, userId)),
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.reports) {
        if (reportIncludesUser(row, userId)) bag.reports.delete(id)
      }
    },
  },
  {
    table: 'sf_chat_attachments',
    exportRows: (bag, userId) => {
      const sent = messageIdsSentBy(bag, userId)
      return [...bag.attachments.values()].filter((row) => sent.has(row.messageId))
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const sent = messageIdsSentBy(bag, userId)
      for (const [id, row] of bag.attachments) {
        if (sent.has(row.messageId)) bag.attachments.delete(id)
      }
    },
  },
]

/**
 * GDPR-style export of this member’s Chat rows.
 * Returns null when userId is empty (caller treats as omit).
 */
export function exportOwnChatRecord(
  bag: ChatAccountBag,
  userId: string,
  opts?: { now?: Date },
): AccountExportPayload | null {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = {} as Record<ChatAccountTableName, unknown[]>
  for (const handlers of CHAT_ACCOUNT_REGISTRY) {
    tables[handlers.table] = handlers.exportRows(bag, id)
  }
  return {
    exportedAt: now.toISOString(),
    userId: id,
    tables,
  }
}

/**
 * Member / Core hide door. Keeps every table’s rows.
 * Never calls purge. Staff accounts are refused (`staff_account`).
 */
export function hideOwnedChatContent(
  bag: ChatAccountBag,
  input: { userId: string; isStaff?: boolean },
  opts?: { now?: Date },
): AccountHideResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }

  const now = opts?.now ?? new Date()
  for (const handlers of CHAT_ACCOUNT_REGISTRY) {
    handlers.hide(bag, userId, now)
  }
  return { ok: true, purged: false }
}

/**
 * Media ids this member uploaded for Chat: files on their sent messages plus
 * their own `chat-draft` uploads. Other members’ files are never listed.
 */
export function chatPurgeMediaIds(
  bag: ChatAccountBag,
  userId: string,
  draftMediaIds: readonly string[] = [],
): string[] {
  const sent = messageIdsSentBy(bag, userId)
  const out = new Set<string>()
  for (const row of bag.attachments.values()) {
    if (sent.has(row.messageId) && row.mediaId.trim()) out.add(row.mediaId.trim())
  }
  for (const id of draftMediaIds) {
    if (id.trim()) out.add(id.trim())
  }
  return [...out]
}

/** Purge order. Groups settle before memberships leave. */
export const CHAT_PURGE_ORDER: readonly ChatAccountTableName[] = [
  'sf_chat_attachments',
  'sf_chat_conversations',
  'sf_chat_members',
  'sf_chat_messages',
  'sf_chat_reports',
  'sf_chat_prefs',
]

/**
 * Core retention final-delete door.
 * Attachments drop before sender ids clear. A group they ran promotes the
 * earliest remaining `joinedAt`, or closes when nobody remains. Memberships
 * leave. Snapshots that include this user are deleted. Not called by the
 * member hide flow. The caller removes `mediaIds` through the Media door.
 */
export function purgeOwnChatRecord(
  bag: ChatAccountBag,
  input: { userId: string; draftMediaIds?: readonly string[] },
): AccountPurgeResult & { mediaIds?: string[] } {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  const mediaIds = chatPurgeMediaIds(bag, userId, input.draftMediaIds)
  const byTable = new Map(CHAT_ACCOUNT_REGISTRY.map((row) => [row.table, row]))
  for (const table of CHAT_PURGE_ORDER) {
    byTable.get(table)?.purge(bag, userId)
  }
  return { ok: true, purged: true, mediaIds }
}

/**
 * In-memory account bag for unit tests.
 * Optional `onPurge` / `onHide` let tests assert the member path never purges.
 */
export function createAccountMemory(opts?: {
  now?: () => Date
  onPurge?: (userId: string) => void
  onHide?: (userId: string) => void
}): {
  bag: ChatAccountBag
  exportOwn: (userId: string) => AccountExportPayload | null
  hideOwned: (input: { userId: string; isStaff?: boolean }) => AccountHideResult
  purgeOwn: (input: {
    userId: string
    draftMediaIds?: readonly string[]
  }) => AccountPurgeResult & { mediaIds?: string[] }
  seedConversation: (row: AccountConversationRow) => void
  seedMember: (row: AccountMemberRow) => void
  seedMessage: (row: AccountMessageRow) => void
  seedPref: (row: AccountPrefRow) => void
  seedReport: (row: AccountReportRow) => void
  seedAttachment: (row: AccountAttachmentRow) => void
} {
  const bag = emptyBag()
  const now = opts?.now ?? (() => new Date())

  return {
    bag,
    exportOwn: (userId) => exportOwnChatRecord(bag, userId, { now: now() }),
    hideOwned: (input) => {
      opts?.onHide?.(input.userId.trim())
      return hideOwnedChatContent(bag, input, { now: now() })
    },
    purgeOwn: (input) => {
      opts?.onPurge?.(input.userId.trim())
      return purgeOwnChatRecord(bag, input)
    },
    seedConversation: (row) => {
      bag.conversations.set(row.id, row)
    },
    seedMember: (row) => {
      bag.members.set(row.id, row)
    },
    seedMessage: (row) => {
      bag.messages.set(row.id, row)
    },
    seedPref: (row) => {
      bag.prefs.set(row.userId, row)
    },
    seedReport: (row) => {
      bag.reports.set(row.id, row)
    },
    seedAttachment: (row) => {
      bag.attachments.set(row.id, row)
    },
  }
}
