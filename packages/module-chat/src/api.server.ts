import 'server-only'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { runChatDoor, type ChatDoorResult } from './door'
import {
  listMessages as listMessagesInStore,
  openOrCreateDm as openOrCreateDmInStore,
  sendMessage as sendMessageInStore,
} from './store'
import type {
  ListMessagesInput,
  ListMessagesResult,
  OpenOrCreateDmInput,
  OpenOrCreateDmResult,
  SendMessageInput,
  SendMessageResult,
} from './types'

export { CHAT_MODULE_ID } from './ids'
export { runChatDoor } from './door'
export type { ChatDoorResult } from './door'
export type {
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
} from './types'

async function chatEnabled(): Promise<boolean> {
  try {
    const settings = await getSiteSettings()
    return isCatalogModuleEnabled(settings, MODULE_IDS.chat)
  } catch {
    return false
  }
}

export async function openOrCreateDm(
  input: OpenOrCreateDmInput,
): Promise<ChatDoorResult<OpenOrCreateDmResult>> {
  return runChatDoor(chatEnabled, () => openOrCreateDmInStore(input))
}

export async function sendMessage(
  input: SendMessageInput,
): Promise<ChatDoorResult<SendMessageResult>> {
  return runChatDoor(chatEnabled, () => sendMessageInStore(input))
}

export async function listMessages(
  input: ListMessagesInput,
): Promise<ChatDoorResult<ListMessagesResult>> {
  return runChatDoor(chatEnabled, () => listMessagesInStore(input))
}
