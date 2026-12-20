import 'server-only'

import type { AccessViewer } from '@/core/acl/types'
import { withLocalePrefix } from '@/core/i18n/path'
import type { AppLocale } from '@/core/i18n'
import { getPersonas, personaMediaSrc } from '@/modules/profiles/api.server'

import { callChatDoor } from './pinned-door'
import type { ChatInboxItemView, ChatThreadView } from './view'

function formatWhen(value: Date | string | null): string | null {
  if (!value) return null
  if (value instanceof Date) return value.toISOString()
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

export async function loadChatInboxView(
  actorUserId: string,
  viewer: AccessViewer,
  locale: AppLocale,
): Promise<ChatInboxItemView[]> {
  const door = await callChatDoor<
    | {
        ok: true
        rows: Array<{
          conversationId: string
          otherUserId: string | null
          kind: 'dm' | 'group'
          title: string
          lastPreview: string
          lastMessageAt: Date | string | null
          unread: number
        }>
      }
    | { ok: false; reason: 'not_member' }
  >('listInbox', { actorUserId })
  if (!door?.ok || !door.value.ok) return []
  const rows = door.value.rows
  const ids = rows
    .map((row) => row.otherUserId)
    .filter((id): id is string => Boolean(id))
  const personas = await getPersonas(ids, viewer)
  return rows.map((row) => {
    const persona = row.otherUserId ? personas.get(row.otherUserId) : null
    const name =
      row.kind === 'group'
        ? row.title.trim() || row.conversationId
        : (persona?.displayName || persona?.handle || row.otherUserId || '').trim()
    return {
      conversationId: row.conversationId,
      href: withLocalePrefix(`/messages/${row.conversationId}`, locale),
      kind: row.kind,
      name,
      avatarSrc: personaMediaSrc(persona?.avatarMediaId) || '',
      lastPreview: row.lastPreview,
      lastMessageAt: formatWhen(row.lastMessageAt),
      unread: row.unread,
    }
  })
}

export async function loadChatThreadView(
  actorUserId: string,
  conversationId: string,
  viewer: AccessViewer,
  page?: { beforeSeq?: number },
): Promise<ChatThreadView | null> {
  const door = await callChatDoor<
    | {
        ok: true
        messages: Array<{
          id: string
          seq: number
          senderId: string
          body: string
          deletedAt: Date | null
          createdAt: Date
          attachments: Array<{ mediaId: string; name: string; mime: string }>
        }>
        conversation: {
          id: string
          kind: 'dm' | 'group'
          title: string
          lastSeq: number
          adminUserId: string
          closedAt: Date | null
        }
        members: Array<{ userId: string }>
        otherLastReadSeq: number | null
        hasMore: boolean
      }
    | { ok: false; reason: 'not_member' }
  >('listMessages', {
    actorUserId,
    conversationId,
    beforeSeq: page?.beforeSeq,
  })
  if (!door?.ok || !door.value.ok) return null
  const thread = door.value
  const memberIds = thread.members.map((row) => row.userId)
  const personas = await getPersonas(memberIds, viewer)
  return {
    conversationId: thread.conversation.id,
    kind: thread.conversation.kind,
    title: thread.conversation.title,
    lastSeq: thread.conversation.lastSeq,
    otherLastReadSeq: thread.otherLastReadSeq,
    adminUserId: thread.conversation.adminUserId,
    actorIsAdmin:
      thread.conversation.kind === 'group' &&
      thread.conversation.adminUserId === actorUserId,
    closed: thread.conversation.closedAt != null,
    members: thread.members.map((row) => {
      const persona = personas.get(row.userId)
      return {
        userId: row.userId,
        name: (persona?.displayName || persona?.handle || row.userId).trim(),
        admin: row.userId === thread.conversation.adminUserId,
      }
    }),
    messages: thread.messages.map((row) => ({
      id: row.id,
      seq: row.seq,
      senderId: row.senderId,
      body: row.deletedAt ? '' : row.body,
      deleted: row.deletedAt != null,
      own: row.senderId === actorUserId,
      createdAt: row.createdAt.toISOString(),
      attachments: row.deletedAt
        ? []
        : row.attachments.map((item) => ({
            mediaId: item.mediaId,
            src: `/api/media/${encodeURIComponent(item.mediaId)}`,
            name: item.name,
            mime: item.mime,
          })),
    })),
    hasMore: thread.hasMore,
  }
}
