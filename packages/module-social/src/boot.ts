/**
 * product:social process boot.
 *
 * Idempotent. Returns immediately when Social is toggled off, so social.sweep
 * is not armed and the member-layout matcher is cleared. Slice 12 registers
 * the challenge handler on that job. While Social is on, member URLs use the
 * `member` nav view outline.
 *
 * `options.isEnabled` is a unit-test seam. Production boot reads the
 * Social catalog toggle.
 */
import {
  pageKeyForLayoutPattern,
  registerLayoutPathMatcher,
  unregisterLayoutPathMatcher,
} from '@/core/nav/layout-view'
import { isCatalogBootEnabled } from '@/core/modules/module-boot'

import { memberHandleFromPathname, SOCIAL_MEMBER_LAYOUT_HREF } from './member-profile'

/** Page key shared by every member URL. Null when the view href is not a pattern. */
export function socialMemberLayoutPageKey(): string | null {
  return pageKeyForLayoutPattern(SOCIAL_MEMBER_LAYOUT_HREF)
}

/** Member URLs (`memberHandleFromPathname`) use the Member nav view’s outline. */
export function registerSocialMemberLayoutView(): void {
  const pageKey = socialMemberLayoutPageKey()
  if (!pageKey) return
  registerLayoutPathMatcher(pageKey, (pathname) => memberHandleFromPathname(pathname) != null)
}

export function clearSocialMemberLayoutView(): void {
  const pageKey = socialMemberLayoutPageKey()
  if (!pageKey) return
  unregisterLayoutPathMatcher(pageKey)
}

export async function bootSocial(options?: {
  isEnabled?: () => Promise<boolean>
}): Promise<void> {
  try {
    const enabled = options?.isEnabled
      ? await options.isEnabled()
      : await (async () => {
          const { MODULE_IDS } = await import('@/core/settings')
          return isCatalogBootEnabled(MODULE_IDS.social)
        })()
    if (!enabled) {
      clearSocialMemberLayoutView()
      return
    }

    registerSocialMemberLayoutView()

    const { ensureSocialSweep } = await import('./sweep')
    ensureSocialSweep()
  } catch (error) {
    console.error('[social] boot failed', error)
    /* pack missing / migrate pending */
  }
}
