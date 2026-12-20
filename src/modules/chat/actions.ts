'use server'

import { getAccessViewer } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import type { AppLocale } from '@/core/i18n'
import { isAppLocale } from '@/core/i18n/locales'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { getRateLimiter } from '@/core/security/rate-limit'
import type { ResolvedMedia } from '@/core/media/resolve'
import {
  MEMBER_UPLOAD_HOURLY_LIMIT,
  ingestChatDraftDocument,
  resolveMediaById,
} from '@/modules/media/api.server'
import { searchPublicPersonas } from '@/modules/profiles/api.server'

import { callChatDoor } from './pinned-door'
import { loadChatInboxView, loadChatThreadView } from './load'
import type { ChatInboxItemView, ChatPersonHit, ChatThreadView } from './view'

export type ChatActionFailure = {
  ok: false
  reason: 'refused' | 'rate_limited' | 'not_member'
}

async function actorId(): Promise<string | null> {
  const session = await getAppSession()
  const user = session?.user as { id?: string; banned?: boolean | null } | undefined
  if (user?.banned) return null
  const viewer = await getAccessViewer()
  const id = viewer.userId?.trim() || ''
  return id || null
}

function asLocale(value: string): AppLocale {
  return isAppLocale(value) ? value : 'en'
}

export async function loadInboxAction(
  locale: string,
): Promise<{ ok: true; rows: ChatInboxItemView[] } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const viewer = await getAccessViewer()
  const rows = await loadChatInboxView(actorUserId, viewer, asLocale(locale))
  return { ok: true, rows }
}

export async function loadThreadAction(
  conversationId: string,
  page?: { beforeSeq?: number },
): Promise<{ ok: true; thread: ChatThreadView } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const viewer = await getAccessViewer()
  const beforeSeq =
    typeof page?.beforeSeq === 'number' && Number.isFinite(page.beforeSeq)
      ? page.beforeSeq
      : undefined
  const thread = await loadChatThreadView(actorUserId, conversationId, viewer, {
    beforeSeq,
  })
  if (!thread) return { ok: false, reason: 'not_member' }
  return { ok: true, thread }
}

export async function markReadAction(
  conversationId: string,
  lastReadSeq?: number,
): Promise<{ ok: true; lastReadSeq: number; unread: number } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await callChatDoor<
    | { ok: true; lastReadSeq: number; unread: number }
    | { ok: false; reason: 'not_member' }
  >('markRead', { actorUserId, conversationId, lastReadSeq })
  if (!door?.ok) return { ok: false, reason: 'refused' }
  if (!door.value.ok) return { ok: false, reason: 'not_member' }
  return {
    ok: true,
    lastReadSeq: door.value.lastReadSeq,
    unread: door.value.unread,
  }
}

export async function uploadChatDocumentAction(
  formData: FormData,
): Promise<
  | { ok: true; mediaId: string; name: string; mime: string }
  | ChatActionFailure
> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }

  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.chat)) {
    return { ok: false, reason: 'refused' }
  }
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.media)) {
    return { ok: false, reason: 'refused' }
  }

  const session = await getAppSession()
  const user = session?.user as { banned?: boolean | null } | undefined
  if (user?.banned) return { ok: false, reason: 'refused' }

  const file = formData.get('file')
  if (!(file instanceof File) || file.size <= 0) {
    return { ok: false, reason: 'refused' }
  }

  const limited = await getRateLimiter().consume(`member-media:${actorUserId}`, {
    limit: MEMBER_UPLOAD_HOURLY_LIMIT,
    windowSec: 3600,
  })
  if (!limited.ok) return { ok: false, reason: 'rate_limited' }

  const stored = await ingestChatDraftDocument({ userId: actorUserId, file })
  if (!stored.ok) return { ok: false, reason: 'refused' }
  return {
    ok: true,
    mediaId: stored.id,
    name: stored.name,
    mime: stored.mime,
  }
}

export async function sendChatMessageAction(input: {
  conversationId: string
  body: string
  clientKey: string
  mediaIds?: string[]
}): Promise<
  | { ok: true; seq: number }
  | ChatActionFailure
> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await callChatDoor<
    | { ok: true; message: { seq: number }; reused: boolean }
    | { ok: false; reason: string }
  >('sendMessage', {
    actorUserId,
    conversationId: input.conversationId,
    body: input.body,
    clientKey: input.clientKey,
    mediaIds: input.mediaIds,
  })
  if (!door?.ok) return { ok: false, reason: 'refused' }
  if (!door.value.ok) {
    if (door.value.reason === 'rate_limited') {
      return { ok: false, reason: 'rate_limited' }
    }
    if (door.value.reason === 'not_member') {
      return { ok: false, reason: 'not_member' }
    }
    return { ok: false, reason: 'refused' }
  }
  return { ok: true, seq: door.value.message.seq }
}

export async function openChatDmAction(
  otherUserId: string,
): Promise<{ ok: true; conversationId: string } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await callChatDoor<
    | { ok: true; conversation: { id: string }; created: boolean }
    | { ok: false; reason: 'refused' | 'rate_limited' }
  >('openOrCreateDm', { actorUserId, otherUserId })
  if (!door?.ok) return { ok: false, reason: 'refused' }
  if (!door.value.ok) {
    if (door.value.reason === 'rate_limited') {
      return { ok: false, reason: 'rate_limited' }
    }
    return { ok: false, reason: 'refused' }
  }
  return { ok: true, conversationId: door.value.conversation.id }
}

export async function reportChatMessageAction(
  messageId: string,
  reason: string,
): Promise<{ ok: true } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await callChatDoor<{ ok: true } | { ok: false; reason: string }>(
    'reportMessage',
    { actorUserId, messageId, reason },
  )
  if (!door?.ok) return { ok: false, reason: 'refused' }
  if (!door.value.ok) {
    if (door.value.reason === 'not_member') {
      return { ok: false, reason: 'not_member' }
    }
    if (door.value.reason === 'rate_limited') {
      return { ok: false, reason: 'rate_limited' }
    }
    return { ok: false, reason: 'refused' }
  }
  return { ok: true }
}

export async function loadOwnChatPrefsAction(): Promise<
  { ok: true; dmPolicy: 'everyone' | 'followers' | 'nobody' } | ChatActionFailure
> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await callChatDoor<
    | { ok: true; prefs: { dmPolicy: 'everyone' | 'followers' | 'nobody' } }
    | { ok: false; reason: 'refused' }
  >('getOwnChatPrefs', { actorUserId })
  if (!door?.ok || !door.value.ok) return { ok: false, reason: 'refused' }
  return { ok: true, dmPolicy: door.value.prefs.dmPolicy }
}

export async function setDmPolicyAction(
  dmPolicy: string,
): Promise<
  { ok: true; dmPolicy: 'everyone' | 'followers' | 'nobody' } | ChatActionFailure
> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await callChatDoor<
    | { ok: true; prefs: { dmPolicy: 'everyone' | 'followers' | 'nobody' } }
    | { ok: false; reason: string }
  >('setDmPolicy', { actorUserId, dmPolicy })
  if (!door?.ok) return { ok: false, reason: 'refused' }
  if (!door.value.ok) {
    if (door.value.reason === 'rate_limited') {
      return { ok: false, reason: 'rate_limited' }
    }
    return { ok: false, reason: 'refused' }
  }
  return { ok: true, dmPolicy: door.value.prefs.dmPolicy }
}

/**
 * Composer image library. Only this member’s unbound `chat-draft` images.
 * An avatar or any other upload never appears here.
 */
export async function listChatDraftImagesAction(): Promise<{
  error?: string
  docs?: ResolvedMedia[]
}> {
  const actorUserId = await actorId()
  if (!actorUserId) return { error: 'Sign in to view your images.' }
  const door = await callChatDoor<
    { ok: true; mediaIds: string[] } | { ok: false; reason: 'refused' }
  >('listChatDraftLibrary', { actorUserId })
  if (!door?.ok || !door.value.ok) return { docs: [] }
  const docs: ResolvedMedia[] = []
  for (const mediaId of door.value.mediaIds.slice(0, 60)) {
    const doc = await resolveMediaById(mediaId, { size: 'thumbnail', preferWebp: true })
    if (doc) docs.push(doc)
  }
  return { docs }
}

export async function tombstoneChatMessageAction(
  messageId: string,
): Promise<{ ok: true } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await callChatDoor<{ ok: true } | { ok: false; reason: string }>(
    'tombstoneMessage',
    { actorUserId, messageId },
  )
  if (!door?.ok) return { ok: false, reason: 'refused' }
  if (!door.value.ok) {
    if (door.value.reason === 'not_member') {
      return { ok: false, reason: 'not_member' }
    }
    return { ok: false, reason: 'refused' }
  }
  return { ok: true }
}

export async function searchChatPeopleAction(
  query: string,
): Promise<{ ok: true; hits: ChatPersonHit[] } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const inbox = await callChatDoor<{ ok: true } | { ok: false; reason: string }>(
    'listInbox',
    { actorUserId },
  )
  if (!inbox?.ok) return { ok: false, reason: 'refused' }
  const hits = await searchPublicPersonas({ q: query, limit: 8 })
  return {
    ok: true,
    hits: hits
      .filter((hit) => hit.userId !== actorUserId)
      .map((hit) => ({
        userId: hit.userId,
        name: hit.displayName,
        handle: hit.handle,
      })),
  }
}

function groupActionFailure(
  door: { ok: false } | { ok: true; value: { ok: false; reason: string } | { ok: true } },
): ChatActionFailure {
  if (!door.ok) return { ok: false, reason: 'refused' }
  if (!door.value.ok) {
    if (door.value.reason === 'rate_limited') {
      return { ok: false, reason: 'rate_limited' }
    }
    if (door.value.reason === 'not_member') {
      return { ok: false, reason: 'not_member' }
    }
    return { ok: false, reason: 'refused' }
  }
  return { ok: false, reason: 'refused' }
}

export async function createChatGroupAction(
  title: string,
): Promise<{ ok: true; conversationId: string } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await callChatDoor<
    | { ok: true; conversation: { id: string } }
    | { ok: false; reason: string }
  >('createGroup', { actorUserId, title })
  if (!door?.ok || !door.value.ok) {
    return door ? groupActionFailure(door) : { ok: false, reason: 'refused' }
  }
  return { ok: true, conversationId: door.value.conversation.id }
}

export async function renameChatGroupAction(
  conversationId: string,
  title: string,
): Promise<{ ok: true } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await callChatDoor<{ ok: true } | { ok: false; reason: string }>(
    'renameGroup',
    { actorUserId, conversationId, title },
  )
  if (!door?.ok || !door.value.ok) {
    return door ? groupActionFailure(door) : { ok: false, reason: 'refused' }
  }
  return { ok: true }
}

export async function addChatGroupMemberAction(
  conversationId: string,
  userId: string,
): Promise<{ ok: true } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await callChatDoor<{ ok: true } | { ok: false; reason: string }>(
    'addGroupMember',
    { actorUserId, conversationId, userId },
  )
  if (!door?.ok || !door.value.ok) {
    return door ? groupActionFailure(door) : { ok: false, reason: 'refused' }
  }
  return { ok: true }
}

export async function removeChatGroupMemberAction(
  conversationId: string,
  userId: string,
): Promise<{ ok: true } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await callChatDoor<{ ok: true } | { ok: false; reason: string }>(
    'removeGroupMember',
    { actorUserId, conversationId, userId },
  )
  if (!door?.ok || !door.value.ok) {
    return door ? groupActionFailure(door) : { ok: false, reason: 'refused' }
  }
  return { ok: true }
}

export async function leaveChatGroupAction(
  conversationId: string,
): Promise<{ ok: true } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await callChatDoor<{ ok: true } | { ok: false; reason: string }>(
    'leaveGroup',
    { actorUserId, conversationId },
  )
  if (!door?.ok || !door.value.ok) {
    return door ? groupActionFailure(door) : { ok: false, reason: 'refused' }
  }
  return { ok: true }
}
