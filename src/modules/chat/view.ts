export type ChatInboxItemView = {
  conversationId: string
  href: string
  kind: 'dm' | 'group'
  name: string
  avatarSrc: string
  lastPreview: string
  lastMessageAt: string | null
  unread: number
}

export type ChatThreadMessageView = {
  id: string
  seq: number
  senderId: string
  body: string
  deleted: boolean
  own: boolean
  createdAt: string
}

export type ChatThreadView = {
  conversationId: string
  kind: 'dm' | 'group'
  title: string
  lastSeq: number
  otherLastReadSeq: number | null
  messages: ChatThreadMessageView[]
}

export type ChatPersonHit = {
  userId: string
  name: string
  handle: string
}

export type ChatLabels = {
  title: string
  emptyInbox: string
  newMessage: string
  searchPeople: string
  searchPlaceholder: string
  noPeople: string
  send: string
  composerPlaceholder: string
  seen: string
  removed: string
  back: string
  pickConversation: string
  genericFailure: string
  rateLimited: string
  unread: string
  signIn: string
}
