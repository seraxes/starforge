import { redirect } from 'next/navigation'

import { withLocalePrefix } from '@/core/i18n/path'

import {
  socialLockdownBlocksGuest,
  type SocialModuleSettings,
} from './pack-settings'

/**
 * When Site lockdown is on, guests on public Social content pages go to locale
 * login with `next=` so URLs do not expose Social chrome or content.
 * Nav ACL alone is not enough — call this on every `/feed…` content page.
 */
export function redirectGuestIfSocialLockdown(input: {
  locale: string
  /** Locale-prefixed path to return to after login. */
  nextPath: string
  viewerUserId: string | null | undefined
  settings: Pick<SocialModuleSettings, 'lockdownEnabled'>
}): void {
  if (input.viewerUserId?.trim()) return
  if (!socialLockdownBlocksGuest(input.settings)) return
  const loginPath = withLocalePrefix('/login', input.locale)
  redirect(`${loginPath}?next=${encodeURIComponent(input.nextPath)}`)
}
