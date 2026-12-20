/**
 * Media server door for Chat PDF and plain-text drafts.
 * Sniffs magic bytes, refuses a client MIME that does not match, and records
 * `sf_media_owners` with context `chat-draft`. Chat does not ship a sniffer.
 */

import 'server-only'

import { decideChatDocumentUpload } from '@/core/media/chat-document'
import { ingestDocumentUpload } from '@/core/media/ingest'
import type { ResolvedMedia } from '@/core/media/resolve'
import { getMediaStorageInfo } from '@/core/media/storage'

import { recordMemberMedia } from './member'

export const CHAT_DRAFT_CONTEXT = 'chat-draft'

export type ChatDraftDocumentResult =
  | { ok: true; id: string; mime: string; name: string; media: ResolvedMedia | null }
  | { ok: false }

/**
 * Store a Chat document draft. A refused file does not write.
 */
export async function ingestChatDraftDocument(input: {
  userId: string
  file: File
}): Promise<ChatDraftDocumentResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false }

  const storage = getMediaStorageInfo()
  if (!storage.ready) return { ok: false }

  const file = input.file
  if (!(file instanceof File) || file.size <= 0) return { ok: false }

  const bytes = new Uint8Array(await file.arrayBuffer())
  const decided = decideChatDocumentUpload({
    mime: file.type,
    name: file.name,
    bytes,
    size: file.size,
  })
  if (!decided.ok) return { ok: false }

  try {
    const stored = await ingestDocumentUpload({
      buffer: Buffer.from(bytes),
      mimeType: decided.mime,
      filename: file.name,
      alt: file.name.replace(/\.[^.]+$/, '') || 'Document',
      privateObject: true,
    })
    await recordMemberMedia({
      userId,
      mediaId: stored.id,
      context: CHAT_DRAFT_CONTEXT,
    })
    return {
      ok: true,
      id: stored.id,
      mime: decided.mime,
      name: file.name,
      media: stored.media,
    }
  } catch {
    return { ok: false }
  }
}
