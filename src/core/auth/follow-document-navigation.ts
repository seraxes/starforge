'use client'

import { safeDocumentHref } from './post-login-navigation'

/** Leave the login page with a real browser navigation (cookies + redirects). */
export function followDocumentNavigation(href: string | undefined): void {
  const safe = safeDocumentHref(href)
  if (!safe || typeof window === 'undefined') return
  window.location.assign(safe)
}
