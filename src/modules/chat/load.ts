import 'server-only'

import type { AccessViewer } from '@/core/acl/types'
import { withLocalePrefix } from '@/core/i18n/path'
import type { AppLocale } from '@/core/i18n'
import { getPersonas, personaMediaSrc } from '@/modules/profiles/api.server'

import { listInbox, listMessages } from './api.server'
import type { ChatInboxItemView, ChatThreadView } from './view'

function formatWhen(value: Date | null): string | null {
  return value ? value.toISOString() : null
}

export async function loadChatInboxView(
  actorUserId: string,
  viewer: AccessViewer,
  locale: AppLocale,
): Promise<ChatInboxItemView[]> {
  const door = await listInbox({ actorUserId })
  if (!door.ok || !door.value.ok) return []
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
  const door = await listMessages({
    actorUserId,
    conversationId,
    beforeSeq: page?.beforeSeq,
  })
  if (!door.ok || !door.value.ok) return null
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
