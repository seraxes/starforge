/**
 * A module nav view whose href contains `[param]` assigns one outline to every
 * public path a pack matcher accepts. The page key is the pattern (`feed/[handle]`,
 * `feed/g/[slug]`, `feed/p/[slug]`, `feed/pages/new/[step]`).
 * It is not a public menu link and cannot own the site root.
 * Brochure pages and exact module hrefs stay on `pageKeyFromPathname`.
 */

type LayoutMatcherGlobal = typeof globalThis & {
  /** Shared across the boot graph and the request graph. A module Map is not. */
  __sfLayoutPathMatchers?: Map<string, (pathname: string) => boolean>
}

function matcherMap(): Map<string, (pathname: string) => boolean> {
  const g = globalThis as LayoutMatcherGlobal
  if (!g.__sfLayoutPathMatchers) g.__sfLayoutPathMatchers = new Map()
  return g.__sfLayoutPathMatchers
}

/** True when href is a layout pattern (`/feed/[handle]`), not one URL. */
export function isLayoutPatternHref(href: string | null | undefined): boolean {
  const value = (href ?? '').trim()
  return /\[[^/\]]+\]/.test(value)
}

/** Page key for a pattern href. `'/feed/[handle]'` → `'feed/[handle]'`. */
export function pageKeyForLayoutPattern(href: string): string | null {
  if (!isLayoutPatternHref(href)) return null
  const raw = href.trim().split('?')[0]?.split('#')[0] ?? ''
  const path = raw.startsWith('/') ? raw : `/${raw}`
  const key = path.replace(/^\/+/, '').replace(/\/+$/, '')
  return key || null
}

/**
 * Page key stored for a module view.
 * Patterns keep the pattern. Every other href uses `exactPageKey` (`pageKeyFromPathname`).
 */
export function pageKeyForModuleHref(
  href: string,
  exactPageKey: (href: string) => string | null,
): string | null {
  const patternKey = pageKeyForLayoutPattern(href)
  if (patternKey) return patternKey
  return exactPageKey(href)
}

/** Layout pattern page key wins. Otherwise the normal page key. */
export function preferLayoutPageKey(
  pathname: string | null | undefined,
  exactPageKey: string | null,
): string | null {
  return matchLayoutPageKey(pathname) ?? exactPageKey
}

/** Public menu href. Pattern views assign an outline and do not render a link. */
export function publicModuleNavHref(href: string | null | undefined): string | null {
  const value = (href ?? '').trim()
  if (!value || isLayoutPatternHref(value)) return null
  return value
}

/**
 * Pack boot registers which public paths use a pattern page key.
 * Same page key replaces the previous matcher. A throwing matcher is skipped.
 */
export function registerLayoutPathMatcher(
  pageKey: string,
  matches: (pathname: string) => boolean,
): void {
  const key = pageKey.trim()
  if (!key) return
  matcherMap().set(key, matches)
}

export function unregisterLayoutPathMatcher(pageKey: string): void {
  matcherMap().delete(pageKey.trim())
}

/** True after a pack boot has registered at least one pattern. */
export function hasLayoutPathMatchers(): boolean {
  return matcherMap().size > 0
}

/** First registered matcher that accepts the pathname, or null. */
export function matchLayoutPageKey(pathname: string | null | undefined): string | null {
  if (pathname == null) return null
  const value = String(pathname)
  if (!value.trim()) return null
  for (const [pageKey, matches] of matcherMap()) {
    try {
      if (matches(value)) return pageKey
    } catch {
      // Fail closed: a broken pack matcher must not take the request down.
    }
  }
  return null
}
