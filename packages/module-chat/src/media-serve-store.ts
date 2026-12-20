/**
 * product:chat — serve-time media access for bound chat attachments and
 * unbound `chat-draft` uploads.
 *
 * App routes `/api/media/[id]` and `/api/media/file/[...key]` call
 * `decideChatMediaServeAccess` through `loadModuleDoor('chat-api-server')`.
 * product:media must not import this pack. Chat looks up the Media owner
 * row through `@/modules/media/api.server`.
 */

import 'server-only'

import { and, eq } from 'drizzle-orm'

import { db } from '@/core/db'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import {
  sfChatAttachments,
  sfChatMembers,
  sfChatMessages,
} from '@/modules/chat/schema'

import {
  CHAT_BOUND_CONTEXT,
  CHAT_DRAFT_CONTEXT,
  decideChatDraftMediaServe,
  decideChatMediaServe,
  isActiveMember,
  isMissingChatTableError,
} from './rules'

export type ChatMediaServeDecision =
  | { bound: false }
  | { bound: true; allow: false }
  | { bound: true; allow: true }

async function chatIsEnabled(): Promise<boolean> {
  try {
    const settings = await getSiteSettings()
    return isCatalogModuleEnabled(settings, MODULE_IDS.chat)
  } catch {
    return false
  }
}

async function findChatOwner(
  mediaId: string,
): Promise<{ userId: string; context: string } | null> {
  const media = await import('@/modules/media/api.server')
  const owner = await media.findMediaOwnerByMediaId(mediaId)
  const context = (owner?.context || '').trim()
  if (!owner || (context !== CHAT_DRAFT_CONTEXT && context !== CHAT_BOUND_CONTEXT)) {
    return null
  }
  return { userId: owner.userId, context }
}

/**
 * Serve gate for a media id. A chat file is an `sf_chat_attachments` row or
 * a Media owner context `chat-draft` (bind does not rewrite that context).
 * Unbound and not a chat draft → `{ bound: false }` so the host continues
 * to the Social gate. Chat off 404s a bound or draft chat file.
 */
export async function decideChatMediaServeAccess(input: {
  mediaId: string
  viewerUserId: string | null
}): Promise<ChatMediaServeDecision> {
  const mediaId = input.mediaId.trim()
  if (!mediaId) return { bound: true, allow: false }

  let attachment: { messageId: string } | undefined
  try {
    const [row] = await db
      .select({ messageId: sfChatAttachments.messageId })
      .from(sfChatAttachments)
      .where(eq(sfChatAttachments.mediaId, mediaId))
      .limit(1)
    attachment = row
  } catch (error) {
    if (!isMissingChatTableError(error)) throw error
  }

  if (attachment) {
    if (!(await chatIsEnabled())) return { bound: true, allow: false }

    const [message] = await db
      .select({
        id: sfChatMessages.id,
        conversationId: sfChatMessages.conversationId,
        seq: sfChatMessages.seq,
        deletedAt: sfChatMessages.deletedAt,
      })
      .from(sfChatMessages)
      .where(eq(sfChatMessages.id, attachment.messageId))
      .limit(1)
    if (!message) return { bound: true, allow: false }

    const viewer = input.viewerUserId?.trim() || ''
    let member:
      | { leftAt: Date | null; firstVisibleSeq: number }
      | undefined
    if (viewer) {
      const [row] = await db
        .select({
          leftAt: sfChatMembers.leftAt,
          firstVisibleSeq: sfChatMembers.firstVisibleSeq,
        })
        .from(sfChatMembers)
        .where(
          and(
            eq(sfChatMembers.conversationId, message.conversationId),
            eq(sfChatMembers.userId, viewer),
          ),
        )
        .limit(1)
      member = row
    }

    return decideChatMediaServe({
      bound: true,
      viewerUserId: viewer || null,
      member: Boolean(member && isActiveMember(member.leftAt)),
      tombstoned: message.deletedAt != null,
      seq: message.seq,
      firstVisibleSeq: member?.firstVisibleSeq ?? 1,
    })
  }

  const owner = await findChatOwner(mediaId)
  if (!owner) return { bound: false }
  if (owner.context === CHAT_BOUND_CONTEXT) return { bound: true, allow: false }

  return decideChatDraftMediaServe({
    chatEnabled: await chatIsEnabled(),
    ownerUserId: owner.userId,
    viewerUserId: input.viewerUserId,
  })
}
