/**
 * Where to send the browser after a successful sign-in.
 *
 * Staff destinations mint a second session cookie in
 * `GET /api/auth/admin-session`, which then redirects to the public site
 * origin. A server action must not `redirect()` there: Next prefetches that
 * URL from the app process (`127.0.0.1` on the live host) and follows the
 * public-origin redirect. That follow never finishes, so the login page stays
 * on "Signing in".
 *
 * Return a same-origin path and let the browser navigate instead.
 */

/** Staff next path. Legacy `/cms` bookmarks land on Core `/admin`. */
export function staffDestination(next: string): string | null {
  if (next === '/cms' || next.startsWith('/cms/')) return '/admin'
  if (next.startsWith('/admin')) return next
  return null
}

/** Same-origin document path only. Rejects open redirects. */
export function safeDocumentHref(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const href = value.trim()
  if (
    !href.startsWith('/') ||
    href.startsWith('//') ||
    href.includes('\\') ||
    href.includes('://')
  ) {
    return null
  }
  return href
}

/**
 * Full document URL for a staff destination. Null means the caller may
 * `redirect()` to a normal page.
 */
export function postLoginDocumentHref(next: string): string | null {
  if (!safeDocumentHref(next)) return null
  const staffNext = staffDestination(next)
  if (!staffNext || !safeDocumentHref(staffNext)) return null
  return `/api/auth/admin-session?next=${encodeURIComponent(staffNext)}`
}
