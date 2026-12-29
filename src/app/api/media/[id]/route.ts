import { NextResponse } from 'next/server'

import { mediaLibraryPreviewKind } from '@/core/media/library-files'
import { isPrivateFormMedia } from '@/core/media/privacy'
import {
  findMediaById,
  preferredMediaUrl,
  toResolvedMedia,
  type MediaSizeName,
} from '@/core/media/resolve'
import type { MediaDoc } from '@/core/media/media-record'
import { requestPublicUrl } from '@/core/security/request-origin'

import { gateChatMediaServe } from '../chat-serve-gate'
import { gateDocumentsMediaServe } from '../documents-serve-gate'
import {
  gateSocialMediaServe,
  isAbsoluteHttpUrl,
  mediaNotFoundResponse,
  siteRelativeMediaFileUrl,
} from '../social-serve-gate'

export const dynamic = 'force-dynamic'

type Ctx = { params: Promise<{ id: string }> }

/**
 * Redirect to a file URL while keeping site-relative paths on the *browser*
 * origin. Do not use `req.url` alone — behind nginx Next's request URL is the
 * listen address (`localhost:3000`), so local `/api/media/file/…` redirects
 * break while absolute S3/CDN URLs still work. Do not use NEXT_PUBLIC_APP_URL
 * either — LAN / tunnel hosts differ from that and CSP img-src 'self' blocks
 * the cross-origin redirect. Absolute http(s) (S3/CDN) pass through only for
 * unrestricted (public / unbound) media.
 */
function redirectToMediaUrl(
  req: Request,
  url: string,
  opts?: { restricted?: boolean; doc?: MediaDoc; size?: MediaSizeName | 'original' },
): NextResponse {
  const raw = url.trim()
  if (!raw) {
    return mediaNotFoundResponse()
  }

  if (opts?.restricted && isAbsoluteHttpUrl(raw)) {
    const sizeEntry =
      opts.size && opts.size !== 'original' ? opts.doc?.sizes?.[opts.size] : null
    const safe = siteRelativeMediaFileUrl({
      path: opts.doc?.path,
      filename: opts.doc?.filename,
      sizePath: sizeEntry?.path,
      sizeFilename: sizeEntry?.filename,
    })
    if (!safe) {
      return mediaNotFoundResponse()
    }
    return NextResponse.redirect(requestPublicUrl(req, safe), 302)
  }

  if (isAbsoluteHttpUrl(raw)) {
    return NextResponse.redirect(raw, 302)
  }
  const path = raw.startsWith('/') ? raw : `/${raw}`
  return NextResponse.redirect(requestPublicUrl(req, path), 302)
}

/**
 * Public bind helper (SF-28 / SF-66 interim).
 * Redirects to the stored file URL for a media id (`/api/media/file/…` or CDN).
 *
 * Query `variant`:
 * - `original` — full uploaded file (use for crop / pan editors — thumbnails are square-cropped)
 * - `large` | `card` | `thumbnail` — WebP derivatives
 * - omit — preferred large/card WebP (existing default)
 *
 * Form respondent attachments (folder=forms / private) are not public —
 * use `/api/admin/form-attachments/[id]` from Core admin.
 * Social-bound files 404 for viewers canViewBoundMedia denies. Unbound files
 * load. Social off still loads a visible public-post file. A missing Social
 * door 404s a Social-upload owner context. A thrown serve gate 404s.
 * Chat-bound files 404 outside the member window. An unbound `chat-draft`
 * file is served only to the member who uploaded it. A missing Chat door
 * 404s a chat-draft file. A file that is neither continues to the Social
 * gate. Allowed chat files stay site-relative. Chat files are private objects,
 * so the Chat gate runs before the private-row 404.
 * Documents company-contract files 404 for a stranger. The courier downloads
 * their own contract. Documents staff may download. A thrown Documents gate,
 * or a missing Documents door on a Documents-bound file, 404s. An unbound
 * file that is not a Documents contract continues to the Chat and Social
 * gates. Allowed Documents files stay site-relative. Signed contract PDFs
 * are private objects, so the Documents gate runs before the private-row 404.
 */
export async function GET(req: Request, ctx: Ctx) {
  const { id } = await ctx.params
  const doc = await findMediaById(id)
  if (!doc) {
    return mediaNotFoundResponse()
  }

  const documentsGate = await gateDocumentsMediaServe(doc.id)
  if (documentsGate.kind === 'deny') {
    return mediaNotFoundResponse()
  }

  let restricted = documentsGate.kind === 'allow'
  if (documentsGate.kind === 'unbound') {
    const chatGate = await gateChatMediaServe(doc.id)
    if (chatGate.kind === 'deny') {
      return mediaNotFoundResponse()
    }
    if (chatGate.kind === 'unbound' && isPrivateFormMedia(doc)) {
      return mediaNotFoundResponse()
    }
    restricted = chatGate.kind === 'allow'
    if (chatGate.kind === 'unbound') {
      const gate = await gateSocialMediaServe(doc.id)
      if (!gate.allow) {
        return mediaNotFoundResponse()
      }
      restricted = gate.restricted === true
    }
  }

  const variant = new URL(req.url).searchParams.get('variant')?.trim().toLowerCase() || ''
  const video = mediaLibraryPreviewKind(doc.mimeType, doc.filename) === 'video'

  if (variant === 'original' || (!variant && video)) {
    const raw = (doc.url || '').trim()
    if (!raw) {
      return mediaNotFoundResponse()
    }
    return redirectToMediaUrl(req, raw, { restricted, doc, size: 'original' })
  }

  if (variant === 'large' || variant === 'card' || variant === 'thumbnail') {
    const url = preferredMediaUrl(doc, {
      size: variant as MediaSizeName,
      preferWebp: true,
    })
    if (!url) {
      return mediaNotFoundResponse()
    }
    return redirectToMediaUrl(req, url, {
      restricted,
      doc,
      size: variant as MediaSizeName,
    })
  }

  const resolved = toResolvedMedia(doc, { preferWebp: true })
  if (!resolved?.url) {
    return mediaNotFoundResponse()
  }
  return redirectToMediaUrl(req, resolved.url, { restricted, doc, size: 'large' })
}
