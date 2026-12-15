/**
 * Header image edit payload (avatar or cover only).
 * The member feed saves this without rewriting the rest of the profile.
 */

export type ProfileImageKind = 'avatar' | 'cover'

const MEDIA_ID_MAX = 64

export function readProfileImageKind(raw: unknown): ProfileImageKind | null {
  return raw === 'avatar' || raw === 'cover' ? raw : null
}

/** Empty id clears the image. Anything with whitespace or a slash is rejected. */
export function readProfileImageMediaId(
  raw: unknown,
): { ok: true; mediaId: string } | { ok: false; error: string } {
  const mediaId = String(raw ?? '').trim().slice(0, MEDIA_ID_MAX)
  if (mediaId && /[\s/\\]/.test(mediaId)) {
    return { ok: false, error: 'That image is not valid.' }
  }
  return { ok: true, mediaId }
}
