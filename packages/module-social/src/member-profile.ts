import { pathnameWithoutLocale } from '@/core/i18n/path'

import { isReservedFeedHandle } from './posts'

/**
 * Social nav view href for the member stream.
 * Page key for `/feed/[handle]` and `/feed/u/[handle]`. Not a public menu link.
 */
export const SOCIAL_MEMBER_LAYOUT_HREF = '/feed/[handle]'

/**
 * Handle the member page would load for this pathname, or null.
 * Matches `loadMember` on `/feed/[handle]` and `/feed/u/[handle]`.
 */
export function memberHandleFromPathname(
  pathname: string | null | undefined,
): string | null {
  if (pathname == null) return null
  const trimmed = String(pathname).trim()
  if (!trimmed) return null

  const path = pathnameWithoutLocale(trimmed)
  const segments = path.split('/').filter(Boolean)
  if (segments[0] !== 'feed') return null

  if (segments.length === 2) {
    const handle = decodeHandle(segments[1])
    if (!handle || isReservedFeedHandle(handle)) return null
    return handle
  }

  if (segments.length === 3 && segments[1] === 'u') {
    const handle = decodeHandle(segments[2])
    if (!handle || !isReservedFeedHandle(handle)) return null
    return handle
  }

  return null
}

/** True unless `showMemberProfileOnPage` is explicitly false. Missing → true. */
export function memberPageShowsProfile(
  settings: { showMemberProfileOnPage?: boolean | null } | null | undefined,
): boolean {
  return settings?.showMemberProfileOnPage !== false
}

function decodeHandle(raw: string | undefined): string {
  if (!raw) return ''
  try {
    return decodeURIComponent(raw).trim()
  } catch {
    return raw.trim()
  }
}
