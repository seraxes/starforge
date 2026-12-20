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

export type ChatThreadAttachmentView = {
  mediaId: string
  src: string
  name: string
  mime: string
}

export type ChatThreadMessageView = {
  id: string
  seq: number
  senderId: string
  body: string
  deleted: boolean
  own: boolean
  createdAt: string
  attachments: ChatThreadAttachmentView[]
}

export type ChatThreadMemberView = {
  userId: string
  name: string
  admin: boolean
}

export type ChatThreadView = {
  conversationId: string
  kind: 'dm' | 'group'
  title: string
  lastSeq: number
  otherLastReadSeq: number | null
  adminUserId: string
  actorIsAdmin: boolean
  closed: boolean
  members: ChatThreadMemberView[]
  messages: ChatThreadMessageView[]
  /** Older messages inside the member window remain. */
  hasMore: boolean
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
  report: string
  remove: string
  reportReason: string
  attachImage: string
  removeImage: string
  attachDocument: string
  removeDocument: string
  documentRefused: string
  newGroup: string
  groupTitle: string
  createGroup: string
  renameGroup: string
  addMember: string
  removeMember: string
  leaveGroup: string
  members: string
  admin: string
  actionFailed: string
  closed: string
  reportSubmit: string
  reportCancel: string
  reportSent: string
  reportReasons: Record<'spam' | 'harassment' | 'hate' | 'sexual' | 'violence' | 'other', string>
  loadEarlier: string
  dmPolicyLabel: string
  dmPolicies: Record<'everyone' | 'followers' | 'nobody', string>
  dmPolicySave: string
  dmPolicySaved: string
}
