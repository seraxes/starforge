/**
 * product:social process boot.
 *
 * Idempotent. Returns immediately when Social is toggled off, so social.sweep
 * is not armed and the member, group, page, and page-wizard layout matchers
 * are cleared. Slice 12 registers the challenge handler on that job. While
 * Social is on, member URLs use the `member` nav view outline, group URLs use
 * `group`, page URLs use `page`, and page wizard URLs use `page-wizard`.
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

import {
  groupSlugFromPathname,
  pageSlugFromPathname,
  SOCIAL_GROUP_LAYOUT_HREF,
  SOCIAL_PAGE_LAYOUT_HREF,
} from './group-page-layout'
import { memberHandleFromPathname, SOCIAL_MEMBER_LAYOUT_HREF } from './member-profile'
import {
  isPageWizardPathname,
  SOCIAL_PAGE_WIZARD_LAYOUT_HREF,
} from './page-wizard-layout'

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

/** Page key shared by every group URL. Null when the view href is not a pattern. */
export function socialGroupLayoutPageKey(): string | null {
  return pageKeyForLayoutPattern(SOCIAL_GROUP_LAYOUT_HREF)
}

/** Group URLs (`groupSlugFromPathname`) use the Group nav view’s outline. */
export function registerSocialGroupLayoutView(): void {
  const pageKey = socialGroupLayoutPageKey()
  if (!pageKey) return
  registerLayoutPathMatcher(pageKey, (pathname) => groupSlugFromPathname(pathname) != null)
}

export function clearSocialGroupLayoutView(): void {
  const pageKey = socialGroupLayoutPageKey()
  if (!pageKey) return
  unregisterLayoutPathMatcher(pageKey)
}

/** Page key shared by every social page URL. Null when the view href is not a pattern. */
export function socialPageLayoutPageKey(): string | null {
  return pageKeyForLayoutPattern(SOCIAL_PAGE_LAYOUT_HREF)
}

/** Page URLs (`pageSlugFromPathname`) use the Page nav view’s outline. */
export function registerSocialPageLayoutView(): void {
  const pageKey = socialPageLayoutPageKey()
  if (!pageKey) return
  registerLayoutPathMatcher(pageKey, (pathname) => pageSlugFromPathname(pathname) != null)
}

export function clearSocialPageLayoutView(): void {
  const pageKey = socialPageLayoutPageKey()
  if (!pageKey) return
  unregisterLayoutPathMatcher(pageKey)
}

/** Page key shared by every page wizard URL. Null when the view href is not a pattern. */
export function socialPageWizardLayoutPageKey(): string | null {
  return pageKeyForLayoutPattern(SOCIAL_PAGE_WIZARD_LAYOUT_HREF)
}

/** Page wizard URLs (`isPageWizardPathname`) use the Page wizard nav view’s outline. */
export function registerSocialPageWizardLayoutView(): void {
  const pageKey = socialPageWizardLayoutPageKey()
  if (!pageKey) return
  registerLayoutPathMatcher(pageKey, (pathname) => isPageWizardPathname(pathname))
}

export function clearSocialPageWizardLayoutView(): void {
  const pageKey = socialPageWizardLayoutPageKey()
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
      clearSocialGroupLayoutView()
      clearSocialPageLayoutView()
      clearSocialPageWizardLayoutView()
      return
    }

    registerSocialMemberLayoutView()
    registerSocialGroupLayoutView()
    registerSocialPageLayoutView()
    registerSocialPageWizardLayoutView()

    const { ensureSocialSweep } = await import('./sweep')
    ensureSocialSweep()
  } catch (error) {
    console.error('[social] boot failed', error)
    /* pack missing / migrate pending */
  }
}
