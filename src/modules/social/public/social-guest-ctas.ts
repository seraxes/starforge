import { withLocalePrefix } from '@/core/i18n/path'
import {
  MODULE_IDS,
  isCatalogModuleEnabled,
  type SiteSettingsData,
} from '@/core/settings'

import {
  socialGuestMayShowRegister,
  type SocialModuleSettings,
} from '../pack-settings'

/** Login (+ optional Register) hrefs for Social guest CTAs. */
export function socialGuestAuthHrefs(input: {
  locale: string
  /** Locale-prefixed return path. */
  nextPath: string
  siteSettings: SiteSettingsData
  packSettings: Pick<
    SocialModuleSettings,
    'lockdownEnabled' | 'allowRegistrationDuringLockdown'
  >
}): { loginHref: string; registerHref: string | null } {
  const loginHref = `${withLocalePrefix('/login', input.locale)}?next=${encodeURIComponent(
    input.nextPath,
  )}`
  const showRegister = socialGuestMayShowRegister(
    input.packSettings,
    isCatalogModuleEnabled(input.siteSettings, MODULE_IDS.registration),
  )
  const registerHref = showRegister
    ? `${withLocalePrefix('/register', input.locale)}?next=${encodeURIComponent(
        input.nextPath,
      )}`
    : null
  return { loginHref, registerHref }
}
