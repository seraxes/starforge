'use server'

import { getAccessViewer } from '@/core/acl/access'
import type { AppLocale } from '@/core/i18n'
import { isAppLocale } from '@/core/i18n/locales'
import { searchPublicPersonas } from '@/modules/profiles/api.server'

import {
  listInbox,
  markRead,
  openOrCreateDm,
  sendMessage,
} from './api.server'
import { loadChatInboxView, loadChatThreadView } from './load'
import type { ChatInboxItemView, ChatPersonHit, ChatThreadView } from './view'

export type ChatActionFailure = {
  ok: false
  reason: 'refused' | 'rate_limited' | 'not_member'
}

async function actorId(): Promise<string | null> {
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
): Promise<{ ok: true; thread: ChatThreadView } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const thread = await loadChatThreadView(actorUserId, conversationId)
  if (!thread) return { ok: false, reason: 'not_member' }
  return { ok: true, thread }
}

export async function markReadAction(
  conversationId: string,
  lastReadSeq?: number,
): Promise<{ ok: true; lastReadSeq: number; unread: number } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await markRead({ actorUserId, conversationId, lastReadSeq })
  if (!door.ok) return { ok: false, reason: 'refused' }
  if (!door.value.ok) return { ok: false, reason: 'not_member' }
  return {
    ok: true,
    lastReadSeq: door.value.lastReadSeq,
    unread: door.value.unread,
  }
}

export async function sendChatMessageAction(input: {
  conversationId: string
  body: string
  clientKey: string
}): Promise<
  | { ok: true; seq: number }
  | ChatActionFailure
> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await sendMessage({
    actorUserId,
    conversationId: input.conversationId,
    body: input.body,
    clientKey: input.clientKey,
  })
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
  return { ok: true, seq: door.value.message.seq }
}

export async function openChatDmAction(
  otherUserId: string,
): Promise<{ ok: true; conversationId: string } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const door = await openOrCreateDm({ actorUserId, otherUserId })
  if (!door.ok) return { ok: false, reason: 'refused' }
  if (!door.value.ok) {
    if (door.value.reason === 'rate_limited') {
      return { ok: false, reason: 'rate_limited' }
    }
    return { ok: false, reason: 'refused' }
  }
  return { ok: true, conversationId: door.value.conversation.id }
}

export async function searchChatPeopleAction(
  query: string,
): Promise<{ ok: true; hits: ChatPersonHit[] } | ChatActionFailure> {
  const actorUserId = await actorId()
  if (!actorUserId) return { ok: false, reason: 'not_member' }
  const inbox = await listInbox({ actorUserId })
  if (!inbox.ok) return { ok: false, reason: 'refused' }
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
