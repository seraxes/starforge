/**
 * Byte responses for `/api/media/file/[...key]`.
 * Chat and Social gates stay on the host route; this only reads storage.
 */

import {
  chatDocumentContentDisposition,
  isChatDocumentMime,
} from './chat-document'
import {
  mediaContentRange,
  mediaUnsatisfiedContentRange,
  parseMediaRangeHeader,
} from './byte-range'
import type { MediaStorage } from './storage/types'

export type MediaFileAccess =
  | { kind: 'deny' }
  | { kind: 'allow'; restricted: boolean; chatAllow: boolean }

export type RespondMediaFileInput = {
  access: MediaFileAccess
  storage: MediaStorage
  key: string
  mimeType: string | null
  filename: string | null
  rangeHeader: string | null
}

function mediaFileNotFound(): Response {
  return Response.json({ error: 'Not found' }, { status: 404 })
}

function cacheControl(access: Extract<MediaFileAccess, { kind: 'allow' }>): string {
  if (!access.restricted) return 'public, max-age=31536000, immutable'
  return access.chatAllow ? 'private' : 'private, no-store'
}

function fileHeaders(input: {
  mime: string
  access: Extract<MediaFileAccess, { kind: 'allow' }>
  filename: string | null
  extra?: Record<string, string>
}): Record<string, string> {
  const chatDocument = input.access.chatAllow && isChatDocumentMime(input.mime)
  return {
    'Content-Type': input.mime,
    'Cache-Control': cacheControl(input.access),
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
    ...(chatDocument
      ? {
          'Content-Disposition': chatDocumentContentDisposition(
            input.filename || 'download',
          ),
        }
      : {}),
    ...input.extra,
  }
}

/**
 * Serve stored bytes. A denied gate 404s before any storage read, including
 * when the request carries `Range`.
 */
export async function respondMediaFile(
  input: RespondMediaFileInput,
): Promise<Response> {
  if (input.access.kind === 'deny') {
    return mediaFileNotFound()
  }

  const parsed = parseMediaRangeHeader(input.rangeHeader)
  if (parsed.kind === 'request') {
    const ranged = await input.storage.readRange(input.key, parsed.request)
    if (!ranged.ok && ranged.reason === 'missing') {
      return mediaFileNotFound()
    }
    if (!ranged.ok) {
      return new Response(null, {
        status: 416,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Range': mediaUnsatisfiedContentRange(ranged.size),
          'Cache-Control': cacheControl(input.access),
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }
    const mime = ranged.mimeType || input.mimeType || 'application/octet-stream'
    return new Response(new Uint8Array(ranged.body), {
      status: 206,
      headers: fileHeaders({
        mime,
        access: input.access,
        filename: input.filename,
        extra: {
          'Content-Range': mediaContentRange(ranged.start, ranged.end, ranged.size),
          'Content-Length': String(ranged.body.byteLength),
        },
      }),
    })
  }

  const stored = await input.storage.read(input.key)
  if (!stored) {
    return mediaFileNotFound()
  }
  const mime = stored.mimeType || input.mimeType || 'application/octet-stream'
  return new Response(new Uint8Array(stored.body), {
    status: 200,
    headers: fileHeaders({
      mime,
      access: input.access,
      filename: input.filename,
      extra: {
        'Content-Length': String(stored.body.byteLength),
      },
    }),
  })
}
