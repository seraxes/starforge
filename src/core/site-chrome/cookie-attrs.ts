/**
 * Mutable cookie attributes shared with Better Auth.
 * Better Auth copies these into its per-cookie attributes at start, so Site Chrome
 * save also pushes domain/path/secure onto those copies via registered listeners.
 * `secure` tracks `shouldUseSecureCookies()` so prod HTTPS and local HTTP stay aligned.
 */

import { shouldUseSecureCookies } from '@/core/security/secure-cookies'

export type SiteChromeCookieAttributes = {
  sameSite: 'lax'
  httpOnly: true
  path: string
  secure: boolean
  /** Host-only when undefined/empty. */
  domain?: string
}

export const siteChromeCookieAttributes: SiteChromeCookieAttributes = {
  sameSite: 'lax',
  httpOnly: true,
  path: '/',
  secure: shouldUseSecureCookies(),
}

type CookieAttributeListener = () => void | Promise<void>

const cookieAttributeListeners = new Set<CookieAttributeListener>()

export function applySiteChromeCookieAttributes(input: {
  cookieDomain?: string
  cookiePath?: string
}): void {
  // Re-sync Secure each apply (env can change across restarts; URL is process env).
  siteChromeCookieAttributes.secure = shouldUseSecureCookies()
  const path = (input.cookiePath ?? '/').trim() || '/'
  siteChromeCookieAttributes.path = path.startsWith('/') ? path : `/${path}`
  const domain = (input.cookieDomain ?? '').trim()
  if (domain) {
    siteChromeCookieAttributes.domain = domain
  } else {
    delete siteChromeCookieAttributes.domain
  }
  for (const listener of cookieAttributeListeners) {
    void Promise.resolve()
      .then(listener)
      .catch((error) => {
        console.error('[site-chrome] cookie attribute listener failed', error)
      })
  }
}

/** Cookie attribute object owned elsewhere (e.g. Better Auth's per-cookie copies). */
export type CookieAttributeTarget = {
  path?: string
  secure?: boolean
  domain?: string
}

/** Copies path, secure, and domain onto `target`. Empty domain removes it (host-only). */
export function copySiteChromeCookieAttributes(
  target: CookieAttributeTarget,
  source: SiteChromeCookieAttributes = siteChromeCookieAttributes,
): void {
  target.path = source.path
  target.secure = source.secure
  if (source.domain) {
    target.domain = source.domain
  } else {
    delete target.domain
  }
}

/** Runs after every `applySiteChromeCookieAttributes`. Failures are logged, not thrown. */
export function onSiteChromeCookieAttributesApplied(
  listener: CookieAttributeListener,
): () => void {
  cookieAttributeListeners.add(listener)
  return () => {
    cookieAttributeListeners.delete(listener)
  }
}
