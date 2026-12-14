import { DEFAULT_LOCALE, isValidLocaleCode } from './locales'
import { stripLocalePrefix } from './path'

/**
 * Public request locale.
 * The URL prefix wins when it is a registered locale. next-intl's header can
 * stay on the default while the browser path is `/hu/…`, which loads the
 * English catalog on a Hungarian URL.
 */
export function localeForPublicRequest(input: {
  requested?: string | null
  pathname?: string | null
}): string {
  const path = (input.pathname || '').trim()
  if (path) {
    const fromPath = stripLocalePrefix(path.startsWith('/') ? path : `/${path}`).locale
    if (fromPath && isValidLocaleCode(fromPath)) return fromPath
  }
  const requested = (input.requested || '').trim()
  if (requested && isValidLocaleCode(requested)) return requested
  return DEFAULT_LOCALE
}
