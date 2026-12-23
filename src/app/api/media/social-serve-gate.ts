/**
 * App-route helper: ask Social whether this media id may be served.
 * product:media stays free of Social imports — routes use loadModuleDoor.
 */

import 'server-only'

import { NextResponse } from 'next/server'

import { getAppSession } from '@/core/auth/session'
import { loadModuleDoor } from '@/generated/module-registry.server'

type MediaOwnerRow = {
  context?: string | null
}

/** MemberMediaPicker contexts Social writes on `sf_media_owners`. */
export const SOCIAL_UPLOAD_CONTEXTS = [
  'social-post',
  'social-story',
  'social-album-cover',
  'social-album-item',
  'social-group-cover',
  'social-group-document',
  'social-page-avatar',
  'social-page-cover',
] as const

const SOCIAL_UPLOAD_CONTEXT_SET = new Set<string>(SOCIAL_UPLOAD_CONTEXTS)

export function isSocialUploadMediaContext(
  context: string | null | undefined,
): boolean {
  const value = (context || '').trim().toLowerCase()
  if (!value) return false
  if (SOCIAL_UPLOAD_CONTEXT_SET.has(value)) return true
  return value.startsWith('social-')
}

async function denyWhenSocialUpload(mediaId: string): Promise<MediaServeGate> {
  const mediaDoor = await loadModuleDoor('media-api-server')
  const findOwner = mediaDoor?.findMediaOwnerByMediaId as
    | ((id: string) => Promise<MediaOwnerRow | null>)
    | undefined
  if (!findOwner) return { allow: false }
  const owner = await findOwner(mediaId)
  if (isSocialUploadMediaContext(owner?.context)) {
    return { allow: false }
  }
  return { allow: true, restricted: false }
}

export type MediaServeGate =
  | { allow: true; restricted: false }
  | { allow: true; restricted: true }
  | { allow: false }

/** Same 404 body shape as a missing file. */
export function mediaNotFoundResponse(): NextResponse {
  return NextResponse.json({ error: 'Not found' }, { status: 404 })
}

/**
 * Social bind check for a media id. A thrown gate denies. A missing Social
 * door denies only Media rows marked as Social uploads; unbound and
 * non-Social library files still load. Explicit deny from the door 404s.
 */
export async function gateSocialMediaServe(
  mediaId: string,
): Promise<MediaServeGate> {
  const id = mediaId.trim()
  if (!id) return { allow: false }

  try {
    const session = await getAppSession()
    const viewerUserId = session?.user?.id?.trim() || null
    const door = await loadModuleDoor('social-api-server')
    const decide = door?.decideSocialMediaServeAccess as
      | ((input: {
          mediaId: string
          viewerUserId: string | null
        }) => Promise<MediaServeGate>)
      | undefined
    if (!decide) {
      return denyWhenSocialUpload(id)
    }
    return await decide({ mediaId: id, viewerUserId })
  } catch (error) {
    console.error('[media] social serve gate failed', error)
    return { allow: false }
  }
}

/** Prefer a site-relative file URL so restricted media never hits a public CDN. */
export function siteRelativeMediaFileUrl(opts: {
  path?: string | null
  filename?: string | null
  sizePath?: string | null
  sizeFilename?: string | null
}): string | null {
  const key =
    opts.sizePath?.trim() ||
    opts.sizeFilename?.trim() ||
    opts.path?.trim() ||
    opts.filename?.trim() ||
    ''
  if (!key) return null
  const path = key.startsWith('/') ? key.slice(1) : key
  if (!path || path.includes('..') || path.includes('\\')) return null
  return `/api/media/file/${path
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/')}`
}

export function isAbsoluteHttpUrl(url: string): boolean {
  const raw = url.trim()
  return raw.startsWith('http://') || raw.startsWith('https://')
}
