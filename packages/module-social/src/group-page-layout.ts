import { pathnameWithoutLocale } from '@/core/i18n/path'

/**
 * Social nav view href for a group wall.
 * Page key for `/feed/g/[slug]`. Not a public menu link.
 */
export const SOCIAL_GROUP_LAYOUT_HREF = '/feed/g/[slug]'

/**
 * Social nav view href for a page wall.
 * Page key for `/feed/p/[slug]`. Not a public menu link.
 */
export const SOCIAL_PAGE_LAYOUT_HREF = '/feed/p/[slug]'

/**
 * Slug the group page would load for this pathname, or null.
 * Matches `/feed/g/[slug]` only. `/feed/groups` stays the directory.
 */
export function groupSlugFromPathname(
  pathname: string | null | undefined,
): string | null {
  return entitySlugFromPathname(pathname, 'g')
}

/**
 * Segment the page wall would load for this pathname, or null.
 * Matches `/feed/p/[slug]` (id, handle, or retired handle).
 * `/feed/pages` and the page wizard stay off this view.
 */
export function pageSlugFromPathname(
  pathname: string | null | undefined,
): string | null {
  return entitySlugFromPathname(pathname, 'p')
}

/** True unless `showPageHeaderOnPage` is explicitly false. Missing → true. */
export function pageWallShowsHeader(
  settings: { showPageHeaderOnPage?: boolean | null } | null | undefined,
): boolean {
  return settings?.showPageHeaderOnPage !== false
}

/** True unless `showGroupHeaderOnPage` is explicitly false. Missing → true. */
export function groupWallShowsHeader(
  settings: { showGroupHeaderOnPage?: boolean | null } | null | undefined,
): boolean {
  return settings?.showGroupHeaderOnPage !== false
}

function entitySlugFromPathname(
  pathname: string | null | undefined,
  marker: 'g' | 'p',
): string | null {
  if (pathname == null) return null
  const trimmed = String(pathname).trim()
  if (!trimmed) return null

  const path = pathnameWithoutLocale(trimmed)
  const segments = path.split('/').filter(Boolean)
  if (segments.length !== 3 || segments[0] !== 'feed' || segments[1] !== marker) {
    return null
  }
  return decodeSegment(segments[2]) || null
}

function decodeSegment(raw: string | undefined): string {
  if (!raw) return ''
  try {
    return decodeURIComponent(raw).trim()
  } catch {
    return raw.trim()
  }
}
