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
}

export type SendMessageResult =
  | { ok: true; message: ChatMessageRecord; reused: boolean }
  | { ok: false; reason: ChatRefuseReason }

export type ListMessagesInput = {
  actorUserId: string
  conversationId: string
}

export type ListMessagesResult =
  | {
      ok: true
      messages: ChatMessageRecord[]
      conversation: ChatConversationRecord
      member: ChatMemberRecord
      otherLastReadSeq: number | null
    }
  | { ok: false; reason: 'not_member' }

export type ChatInboxRow = {
  conversationId: string
  kind: ChatConversationKind
  title: string
  otherUserId: string | null
  lastPreview: string
  lastMessageAt: Date | null
  lastSeq: number
  lastReadSeq: number
  unread: number
}

export type ListInboxInput = {
  actorUserId: string
}

export type ListInboxResult = { ok: true; rows: ChatInboxRow[] }

export type MarkReadInput = {
  actorUserId: string
  conversationId: string
  lastReadSeq?: number
}

export type MarkReadResult =
  | { ok: true; lastReadSeq: number; unread: number }
  | { ok: false; reason: 'not_member' }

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
  insertMember: (row: ChatMemberRecord) => Promise<void>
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
  listVisibleMessages: (
    conversationId: string,
    firstVisibleSeq: number,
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
}
