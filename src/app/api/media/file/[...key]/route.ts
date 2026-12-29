import { respondMediaFile } from '@/core/media/file-bytes'
import { isPrivateFormMedia } from '@/core/media/privacy'
import { findStoredObjectByKey } from '@/core/media/document-store'
import { getMediaStorage } from '@/core/media/storage'
import { assertSafeMediaKey } from '@/core/media/storage-key'

import { gateChatMediaServe } from '../../chat-serve-gate'
import { gateDocumentsMediaServe } from '../../documents-serve-gate'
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
 * Social-bound files 404 for viewers canViewBoundMedia denies, and never send
 * Cache-Control: public when restricted. Unbound files load. Social off still
 * loads a visible public-post file. A missing Social door 404s a Social-upload
 * owner context. A thrown serve gate 404s.
 * Chat-bound files 404 outside the member window and use Cache-Control: private.
 * An unbound `chat-draft` file is served only to its uploader. A missing Chat
 * door 404s a chat-draft file. Allowed draft and bound chat files stay private.
 * A bound or draft chat PDF or plain-text file downloads as an attachment.
 * Chat images may stay inline so the thread can still show them.
 * Documents company-contract files 404 for a stranger. The courier downloads
 * their own contract. Documents staff may download. A thrown Documents gate,
 * or a missing Documents door on a Documents-bound file, 404s. An unbound
 * file that is not a Documents contract continues to the Chat and Social
 * gates. Allowed Documents files use Cache-Control: private. Signed contract
 * PDFs are private objects, so the Documents gate runs before the private-row
 * 404.
 * `Range` is honored after those gates: a satisfiable range is 206, a range
 * past the end is 416, and a denied gate still 404s.
 */
export async function GET(req: Request, ctx: Ctx) {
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

  const documentsGate = await gateDocumentsMediaServe(object.mediaId)
  if (documentsGate.kind === 'deny') {
    return mediaNotFoundResponse()
  }

  let restricted = documentsGate.kind === 'allow'
  let chatGate: Awaited<ReturnType<typeof gateChatMediaServe>> = {
    kind: 'unbound',
  }
  if (documentsGate.kind === 'unbound') {
    chatGate = await gateChatMediaServe(object.mediaId)
    if (chatGate.kind === 'deny') {
      return mediaNotFoundResponse()
    }
    if (
      chatGate.kind === 'unbound' &&
      isPrivateFormMedia({ folder: object.folder, private: object.isPrivate })
    ) {
      return mediaNotFoundResponse()
    }
    restricted = chatGate.kind === 'allow'
    if (chatGate.kind === 'unbound') {
      const gate = await gateSocialMediaServe(object.mediaId)
      if (!gate.allow) {
        return mediaNotFoundResponse()
      }
      restricted = gate.restricted === true
    }
  }

  return respondMediaFile({
    access: {
      kind: 'allow',
      restricted,
      chatAllow: chatGate.kind === 'allow',
    },
    storage: getMediaStorage(),
    key: object.key,
    mimeType: object.mimeType,
    filename: object.filename,
    rangeHeader: req.headers.get('range'),
  })
}
