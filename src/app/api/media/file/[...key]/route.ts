import { NextResponse } from 'next/server'

import {
  chatDocumentContentDisposition,
  isChatDocumentMime,
} from '@/core/media/chat-document'
import { isPrivateFormMedia } from '@/core/media/privacy'
import { findStoredObjectByKey } from '@/core/media/document-store'
import { getMediaStorage } from '@/core/media/storage'
import { assertSafeMediaKey } from '@/core/media/storage-key'

import { gateChatMediaServe } from '../../chat-serve-gate'
import {
  gateSocialMediaServe,
  mediaNotFoundResponse,
} from '../../social-serve-gate'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ key: string[] }> }

/**
 * Public bytes for a media storage key (original or derivative).
 * Keys follow the category prefix (`logos/events/photo.webp`).
 * Private / form files are not served here, except a private chat file the
 * Chat gate allows (the gate runs first). A bare filename still resolves
 * so older `/api/media/file/<name>` links keep working.
 * Social-bound non-public files 404 for viewers canViewBoundMedia denies, and
 * never send Cache-Control: public when restricted.
 * Chat-bound files 404 outside the member window and use Cache-Control: private.
 * An unbound `chat-draft` file is served only to its uploader. A missing Chat
 * door 404s a chat-draft file. Allowed draft and bound chat files stay private.
 * A bound or draft chat PDF or plain-text file downloads as an attachment.
 * Chat images may stay inline so the thread can still show them.
 */
export async function GET(_req: Request, ctx: Ctx) {
  const { key: parts } = await ctx.params
  let key = ''
  try {
    key = assertSafeMediaKey((parts || []).join('/'))
  } catch {
    return mediaNotFoundResponse()
  }

  const object = await findStoredObjectByKey(key)
  if (!object) {
    return mediaNotFoundResponse()
  }

  const chatGate = await gateChatMediaServe(object.mediaId)
  if (chatGate.kind === 'deny') {
    return mediaNotFoundResponse()
  }
  if (
    chatGate.kind === 'unbound' &&
    isPrivateFormMedia({ folder: object.folder, private: object.isPrivate })
  ) {
    return mediaNotFoundResponse()
  }
  let restricted = chatGate.kind === 'allow'
  if (chatGate.kind === 'unbound') {
    const gate = await gateSocialMediaServe(object.mediaId)
    if (!gate.allow) {
      return mediaNotFoundResponse()
    }
    restricted = gate.restricted === true
  }

  const stored = await getMediaStorage().read(object.key)
  if (!stored) {
    return mediaNotFoundResponse()
  }

  const mime = stored.mimeType || object.mimeType || 'application/octet-stream'
  const chatDocument = chatGate.kind === 'allow' && isChatDocumentMime(mime)
  return new NextResponse(new Uint8Array(stored.body), {
    status: 200,
    headers: {
      'Content-Type': mime,
      'Cache-Control': restricted
        ? chatGate.kind === 'allow'
          ? 'private'
          : 'private, no-store'
        : 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      ...(chatDocument
        ? {
            'Content-Disposition': chatDocumentContentDisposition(
              object.filename || 'download',
            ),
          }
        : {}),
    },
  })
}
