import 'server-only'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import {
  exportOwnChatRecordFromDb,
  hideOwnedChatContentInDb,
  purgeOwnChatRecordFromDb,
} from './account-store'
import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
} from './account'
import { runChatDoor, type ChatDoorResult } from './door'
import { decideChatMediaServeAccess as decideChatMediaServeAccessInStore } from './media-serve-store'
import type { ChatMediaServeDecision } from './media-serve-store'
import {
  addGroupMember as addGroupMemberInStore,
  createGroup as createGroupInStore,
  leaveGroup as leaveGroupInStore,
  listChatReports as listChatReportsInStore,
  listInbox as listInboxInStore,
  listMessages as listMessagesInStore,
  markRead as markReadInStore,
  openOrCreateDm as openOrCreateDmInStore,
  removeGroupMember as removeGroupMemberInStore,
  renameGroup as renameGroupInStore,
  reportMessage as reportMessageInStore,
  resolveChatReport as resolveChatReportInStore,
  sendMessage as sendMessageInStore,
  tombstoneMessage as tombstoneMessageInStore,
  getOwnChatPrefs as getOwnChatPrefsInStore,
  setDmPolicy as setDmPolicyInStore,
  setChatDisabled as setChatDisabledInStore,
  listChatDisabled as listChatDisabledInStore,
  listChatDraftLibrary as listChatDraftLibraryInStore,
} from './store'
import type {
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
  SetChatDisabledInput,
  SetChatDisabledResult,
  SetDmPolicyInput,
  SetDmPolicyResult,
  ListChatReportsInput,
  ListChatReportsResult,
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

export { CHAT_MODULE_ID } from './ids'
export { runChatDoor } from './door'
export type { ChatDoorResult } from './door'
export type { ChatMediaServeDecision } from './media-serve-store'
export type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  AccountDoorRefuseReason,
  ChatAccountTableName,
} from './account'
export {
  CHAT_ACCOUNT_TABLE_NAMES,
  CHAT_ACCOUNT_REGISTRY,
  listRegisteredChatAccountTables,
  listSfChatTablesFromSchemaSource,
  exportOwnChatRecord as exportOwnChatRecordPure,
  hideOwnedChatContent as hideOwnedChatContentPure,
  purgeOwnChatRecord as purgeOwnChatRecordPure,
} from './account'
export {
  exportOwnChatRecordFromDb,
  hideOwnedChatContentInDb,
  purgeOwnChatRecordFromDb,
} from './account-store'
export type {
  AddGroupMemberInput,
  AddGroupMemberResult,
  ChatAttachmentRecord,
  ChatConversationRecord,
  ChatInboxRow,
  ChatMemberRecord,
  ChatMessageRecord,
  ChatMessageWithAttachments,
  ChatPublishPayload,
  ChatRefuseReason,
  ChatReportRecord,
  ChatStaffGate,
  ChatOwnPrefs,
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
  SetChatDisabledInput,
  SetChatDisabledResult,
  SetDmPolicyInput,
  SetDmPolicyResult,
  TombstoneMessageInput,
  TombstoneMessageResult,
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

export async function listInbox(
  input: ListInboxInput,
): Promise<ChatDoorResult<ListInboxResult>> {
  return runChatDoor(chatEnabled, () => listInboxInStore(input))
}

export async function markRead(
  input: MarkReadInput,
): Promise<ChatDoorResult<MarkReadResult>> {
  return runChatDoor(chatEnabled, () => markReadInStore(input))
}

export async function reportMessage(
  input: ReportMessageInput,
): Promise<ChatDoorResult<ReportMessageResult>> {
  return runChatDoor(chatEnabled, () => reportMessageInStore(input))
}

export async function tombstoneMessage(
  input: TombstoneMessageInput,
): Promise<ChatDoorResult<TombstoneMessageResult>> {
  return runChatDoor(chatEnabled, () => tombstoneMessageInStore(input))
}

export async function listChatReports(
  input: ListChatReportsInput,
): Promise<ChatDoorResult<ListChatReportsResult>> {
  return runChatDoor(chatEnabled, () => listChatReportsInStore(input))
}

export async function resolveChatReport(
  input: ResolveChatReportInput,
): Promise<ChatDoorResult<ResolveChatReportResult>> {
  return runChatDoor(chatEnabled, () => resolveChatReportInStore(input))
}

export async function createGroup(
  input: CreateGroupInput,
): Promise<ChatDoorResult<CreateGroupResult>> {
  return runChatDoor(chatEnabled, () => createGroupInStore(input))
}

export async function renameGroup(
  input: RenameGroupInput,
): Promise<ChatDoorResult<RenameGroupResult>> {
  return runChatDoor(chatEnabled, () => renameGroupInStore(input))
}

export async function addGroupMember(
  input: AddGroupMemberInput,
): Promise<ChatDoorResult<AddGroupMemberResult>> {
  return runChatDoor(chatEnabled, () => addGroupMemberInStore(input))
}

export async function removeGroupMember(
  input: RemoveGroupMemberInput,
): Promise<ChatDoorResult<RemoveGroupMemberResult>> {
  return runChatDoor(chatEnabled, () => removeGroupMemberInStore(input))
}

export async function leaveGroup(
  input: LeaveGroupInput,
): Promise<ChatDoorResult<LeaveGroupResult>> {
  return runChatDoor(chatEnabled, () => leaveGroupInStore(input))
}

export async function getOwnChatPrefs(input: {
  actorUserId: string
}): Promise<ChatDoorResult<GetOwnChatPrefsResult>> {
  return runChatDoor(chatEnabled, () => getOwnChatPrefsInStore(input))
}

/** Member write: who may start a DM (`everyone`, `followers`, `nobody`). */
export async function setDmPolicy(
  input: SetDmPolicyInput,
): Promise<ChatDoorResult<SetDmPolicyResult>> {
  return runChatDoor(chatEnabled, () => setDmPolicyInStore(input))
}

/** Staff write: set or clear `chatDisabledAt`. Report-queue gate. */
export async function setChatDisabled(
  input: SetChatDisabledInput,
): Promise<ChatDoorResult<SetChatDisabledResult>> {
  return runChatDoor(chatEnabled, () => setChatDisabledInStore(input))
}

export async function listChatDisabled(
  input: ListChatDisabledInput,
): Promise<ChatDoorResult<ListChatDisabledResult>> {
  return runChatDoor(chatEnabled, () => listChatDisabledInStore(input))
}

/** Composer image library: own unbound `chat-draft` media ids only. */
export async function listChatDraftLibrary(input: {
  actorUserId: string
}): Promise<ChatDoorResult<ListChatDraftLibraryResult>> {
  return runChatDoor(chatEnabled, () => listChatDraftLibraryInStore(input))
}

/**
 * Serve gate for a media id. A chat file is an attachment row or a Media
 * owner context `chat-draft`. Unbound and not a draft → `{ bound: false }`.
 * Bound or draft and refused → `{ bound: true, allow: false }`. Host routes
 * call this through `loadModuleDoor('chat-api-server')`. Chat off still
 * denies a bound or draft chat file.
 */
export async function decideChatMediaServeAccess(input: {
  mediaId: string
  viewerUserId: string | null
}): Promise<ChatMediaServeDecision> {
  return decideChatMediaServeAccessInStore(input)
}

/**
 * Account download block for this member’s Chat rows.
 * Through `loadModuleDoor('chat-api-server')`. Null when Chat is off or id empty.
 */
export async function exportOwnChatRecord(
  userId: string,
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  if (!(await chatEnabled())) return null
  return exportOwnChatRecordFromDb(id)
}

/**
 * Hide this member’s Chat content. Keeps rows; never purges.
 * Through `loadModuleDoor('chat-api-server')`. Staff accounts refused.
 */
export async function hideOwnedChatContent(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  if (!(await chatEnabled())) return { ok: false, reason: 'disabled' }
  return hideOwnedChatContentInDb(input)
}

/**
 * Purge this member’s Chat rows. Core retention final-delete only.
 * Through `loadModuleDoor('chat-api-server')`. Not called by hide.
 */
export async function purgeOwnChatRecord(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  if (!(await chatEnabled())) return { ok: false, reason: 'disabled' }
  return purgeOwnChatRecordFromDb(input)
}
