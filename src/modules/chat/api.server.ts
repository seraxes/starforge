import 'server-only'

export {
  CHAT_MODULE_ID,
  runChatDoor,
  openOrCreateDm,
  sendMessage,
  listMessages,
} from '@seraxes/module-chat/api.server'
export type {
  ChatDoorResult,
  ChatConversationRecord,
  ChatMemberRecord,
  ChatMessageRecord,
  ChatPublishPayload,
  ChatRefuseReason,
  ListMessagesInput,
  ListMessagesResult,
  OpenOrCreateDmInput,
  OpenOrCreateDmResult,
  SendMessageInput,
  SendMessageResult,
} from '@seraxes/module-chat/api.server'
