import 'server-only'

export {
  CHAT_MODULE_ID,
  runChatDoor,
  openOrCreateDm,
  sendMessage,
  listMessages,
  listInbox,
  markRead,
} from '@seraxes/module-chat/api.server'
export type {
  ChatDoorResult,
  ChatConversationRecord,
  ChatInboxRow,
  ChatMemberRecord,
  ChatMessageRecord,
  ChatPublishPayload,
  ChatRefuseReason,
  ListInboxInput,
  ListInboxResult,
  ListMessagesInput,
  ListMessagesResult,
  MarkReadInput,
  MarkReadResult,
  OpenOrCreateDmInput,
  OpenOrCreateDmResult,
  SendMessageInput,
  SendMessageResult,
} from '@seraxes/module-chat/api.server'
