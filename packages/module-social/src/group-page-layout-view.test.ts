import assert from 'node:assert/strict'
import { after, describe, it } from 'node:test'

import { pageKeyForModuleHref, preferLayoutPageKey, publicModuleNavHref } from '@/core/nav/layout-view'

import {
  bootSocial,
  clearSocialGroupLayoutView,
  clearSocialMemberLayoutView,
  clearSocialPageLayoutView,
  clearSocialPageWizardLayoutView,
  registerSocialGroupLayoutView,
  registerSocialMemberLayoutView,
  registerSocialPageLayoutView,
  registerSocialPageWizardLayoutView,
  socialGroupLayoutPageKey,
  socialPageLayoutPageKey,
  socialPageWizardLayoutPageKey,
} from './boot'
import {
  groupSlugFromPathname,
  pageSlugFromPathname,
  SOCIAL_GROUP_LAYOUT_HREF,
  SOCIAL_PAGE_LAYOUT_HREF,
} from './group-page-layout'
import {
  isPageWizardPathname,
  SOCIAL_PAGE_WIZARD_LAYOUT_HREF,
} from './page-wizard-layout'
import manifest from '@/modules/social/manifest'

const GROUP_KEY = 'feed/g/[slug]'
const PAGE_KEY = 'feed/p/[slug]'
const MEMBER_KEY = 'feed/[handle]'
const WIZARD_KEY = 'feed/pages/new/[step]'

/** Stand-in for `pageKeyFromPathname` on Social routes (first segment). */
function feedPageKey(pathname: string): string | null {
  if (pathname === '/feed' || pathname.startsWith('/feed/') || pathname.startsWith('/en/feed')) {
    return 'feed'
  }
  return null
}

function registerGroupAndPage(): void {
  registerSocialGroupLayoutView()
  registerSocialPageLayoutView()
}

after(() => {
  clearSocialMemberLayoutView()
  clearSocialGroupLayoutView()
  clearSocialPageLayoutView()
  clearSocialPageWizardLayoutView()
})

describe('Social group and page layout views', () => {
  it('declares Group and Page views on the Social manifest', () => {
    const group = manifest.navViews?.find((row) => row.key === 'group')
    const page = manifest.navViews?.find((row) => row.key === 'page')
    const wizard = manifest.navViews?.find((row) => row.key === 'page-wizard')
    const groups = manifest.navViews?.find((row) => row.key === 'groups')
    const pages = manifest.navViews?.find((row) => row.key === 'pages')

    assert.equal(group?.label, 'Group')
    assert.equal(group?.href, SOCIAL_GROUP_LAYOUT_HREF)
    assert.equal(page?.label, 'Page')
    assert.equal(page?.href, SOCIAL_PAGE_LAYOUT_HREF)
    assert.equal(wizard?.label, 'Page wizard')
    assert.equal(wizard?.href, SOCIAL_PAGE_WIZARD_LAYOUT_HREF)
    assert.equal(
      manifest.navViews?.some((row) => row.key === 'group-wizard'),
      false,
    )
    assert.equal(socialGroupLayoutPageKey(), GROUP_KEY)
    assert.equal(socialPageLayoutPageKey(), PAGE_KEY)
    assert.equal(socialPageWizardLayoutPageKey(), WIZARD_KEY)
    assert.equal(pageKeyForModuleHref(SOCIAL_PAGE_WIZARD_LAYOUT_HREF, () => 'feed'), WIZARD_KEY)
    assert.equal(publicModuleNavHref(SOCIAL_PAGE_WIZARD_LAYOUT_HREF), null)
    assert.equal(pageKeyForModuleHref(SOCIAL_GROUP_LAYOUT_HREF, () => 'feed'), GROUP_KEY)
    assert.equal(pageKeyForModuleHref(SOCIAL_PAGE_LAYOUT_HREF, () => 'feed'), PAGE_KEY)
    assert.equal(publicModuleNavHref(SOCIAL_GROUP_LAYOUT_HREF), null)
    assert.equal(publicModuleNavHref(SOCIAL_PAGE_LAYOUT_HREF), null)
    assert.equal(groups?.href, '/feed/groups')
    assert.equal(pages?.href, '/feed/pages')
    assert.equal(pageKeyForModuleHref('/feed/groups', () => 'feed'), 'feed')
    assert.equal(pageKeyForModuleHref('/feed/pages', () => 'feed'), 'feed')
    assert.equal(publicModuleNavHref('/feed/groups'), '/feed/groups')
    assert.equal(publicModuleNavHref('/feed/pages'), '/feed/pages')
  })

  it('reads a group or page slug only from the wall path', () => {
    assert.equal(groupSlugFromPathname('/feed/g/team'), 'team')
    assert.equal(groupSlugFromPathname('/en/feed/g/night-ops?tab=wall#top'), 'night-ops')
    assert.equal(pageSlugFromPathname('/feed/p/night-ops'), 'night-ops')
    assert.equal(pageSlugFromPathname('/en/feed/p/hq'), 'hq')

    for (const path of [
      '/feed/groups',
      '/feed/pages',
      '/feed/pages/new',
      '/feed/pages/new/name',
      '/feed/pages/d/draft/name',
      '/feed/g',
      '/feed/p',
      '/feed/g/team/extra',
      '/feed/p/hq/extra',
      '/feed/demo',
      '/feed/post/abc',
      '',
    ]) {
      assert.equal(groupSlugFromPathname(path), null, path)
      assert.equal(pageSlugFromPathname(path), null, path)
    }
    assert.equal(groupSlugFromPathname(null), null)
    assert.equal(pageSlugFromPathname(null), null)
    assert.equal(groupSlugFromPathname('/feed/p/hq'), null)
    assert.equal(pageSlugFromPathname('/feed/g/team'), null)
  })

  it('keeps directories, member URLs, and posts on the feed page key', () => {
    clearSocialPageWizardLayoutView()
    registerGroupAndPage()
    for (const path of [
      '/feed',
      '/feed/groups',
      '/feed/groups/new',
      '/feed/groups/new/category',
      '/feed/groups/d/draft/name',
      '/feed/pages',
      '/feed/people',
      '/feed/post/abc',
      '/feed/g',
      '/feed/p',
      '/feed/demo',
      '/feed/u/people',
    ]) {
      assert.equal(preferLayoutPageKey(path, feedPageKey(path)), 'feed', path)
    }
  })

  it('uses the page wizard page key for wizard routes only', () => {
    registerGroupAndPage()
    registerSocialMemberLayoutView()
    registerSocialPageWizardLayoutView()
    for (const path of [
      '/feed/pages/new',
      '/feed/pages/new/category',
      '/feed/pages/d/draft',
      '/feed/pages/d/draft/name',
      '/hu/feed/pages/new/name?x=1#top',
    ]) {
      assert.equal(isPageWizardPathname(path), true, path)
      assert.equal(preferLayoutPageKey(path, feedPageKey(path)), WIZARD_KEY, path)
    }
    for (const path of [
      '',
      '/feed/pages',
      '/feed/pages/new/name/extra',
      '/feed/pages/d',
      '/feed',
      '/feed/people',
      '/feed/groups',
      '/feed/g/team',
      '/feed/p/hq',
      '/feed/demo',
    ]) {
      assert.equal(isPageWizardPathname(path), false, path)
      assert.notEqual(preferLayoutPageKey(path, feedPageKey(path)), WIZARD_KEY, path)
    }
    assert.equal(isPageWizardPathname(null), false)
    assert.equal(preferLayoutPageKey('/feed/pages', feedPageKey('/feed/pages')), 'feed')
    assert.equal(preferLayoutPageKey('/feed/g/team', feedPageKey('/feed/g/team')), GROUP_KEY)
    assert.equal(preferLayoutPageKey('/feed/p/hq', feedPageKey('/feed/p/hq')), PAGE_KEY)
    assert.equal(preferLayoutPageKey('/feed/demo', feedPageKey('/feed/demo')), MEMBER_KEY)
  })

  it('uses the group and page page keys for wall URLs', () => {
    registerGroupAndPage()
    for (const path of ['/feed/g/team', '/en/feed/g/night-ops?tab=wall#top']) {
      assert.equal(preferLayoutPageKey(path, feedPageKey(path)), GROUP_KEY, path)
    }
    for (const path of ['/feed/p/night-ops', '/en/feed/p/hq?x=1']) {
      assert.equal(preferLayoutPageKey(path, feedPageKey(path)), PAGE_KEY, path)
    }
  })

  it('does not take a member URL when the member view is also registered', () => {
    registerSocialMemberLayoutView()
    registerGroupAndPage()
    assert.equal(preferLayoutPageKey('/feed/demo', feedPageKey('/feed/demo')), MEMBER_KEY)
    assert.equal(preferLayoutPageKey('/feed/g/team', feedPageKey('/feed/g/team')), GROUP_KEY)
    assert.equal(preferLayoutPageKey('/feed/p/hq', feedPageKey('/feed/p/hq')), PAGE_KEY)
    assert.equal(preferLayoutPageKey('/feed/groups', feedPageKey('/feed/groups')), 'feed')
    assert.equal(preferLayoutPageKey('/feed/pages', feedPageKey('/feed/pages')), 'feed')
  })

  it('clears the group, page, and page wizard page keys when Social boot is disabled', async () => {
    registerGroupAndPage()
    registerSocialPageWizardLayoutView()
    await bootSocial({ isEnabled: async () => false })
    assert.equal(preferLayoutPageKey('/feed/g/team', 'feed'), 'feed')
    assert.equal(preferLayoutPageKey('/feed/p/hq', 'feed'), 'feed')
    assert.equal(preferLayoutPageKey('/feed/pages/new', 'feed'), 'feed')
    assert.equal(preferLayoutPageKey('/feed/pages/d/draft/name', 'feed'), 'feed')
  })
})
