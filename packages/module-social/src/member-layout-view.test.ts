import assert from 'node:assert/strict'
import { after, describe, it } from 'node:test'

import { pageKeyForModuleHref, preferLayoutPageKey } from '@/core/nav/layout-view'

import {
  bootSocial,
  clearSocialGroupLayoutView,
  clearSocialMemberLayoutView,
  clearSocialPageLayoutView,
  registerSocialMemberLayoutView,
  socialMemberLayoutPageKey,
} from './boot'
import manifest from '@/modules/social/manifest'
import { memberHandleFromPathname, SOCIAL_MEMBER_LAYOUT_HREF } from './member-profile'

const MEMBER_KEY = 'feed/[handle]'

/** Stand-in for `pageKeyFromPathname` on Social routes (first segment). */
function feedPageKey(pathname: string): string | null {
  if (memberHandleFromPathname(pathname)) return 'feed'
  if (pathname === '/feed' || pathname.startsWith('/feed/')) return 'feed'
  return null
}

after(() => {
  clearSocialMemberLayoutView()
  clearSocialGroupLayoutView()
  clearSocialPageLayoutView()
})

describe('Social member layout view', () => {
  it('declares the Member view on the Social manifest', () => {
    const view = manifest.navViews?.find((row) => row.key === 'member')
    assert.equal(view?.label, 'Member')
    assert.equal(view?.href, SOCIAL_MEMBER_LAYOUT_HREF)
    assert.equal(socialMemberLayoutPageKey(), MEMBER_KEY)
    assert.equal(pageKeyForModuleHref(SOCIAL_MEMBER_LAYOUT_HREF, () => 'feed'), MEMBER_KEY)
    assert.equal(pageKeyForModuleHref('/feed/people', () => 'feed'), 'feed')
  })

  it('does not use the member page key for directory, post, or non-reserved /u/ paths', () => {
    clearSocialGroupLayoutView()
    clearSocialPageLayoutView()
    registerSocialMemberLayoutView()
    for (const path of ['/feed', '/feed/people', '/feed/post/abc', '/feed/u/demo', '/feed/g/team']) {
      assert.equal(preferLayoutPageKey(path, feedPageKey(path)), 'feed', path)
    }
  })

  it('uses the member page key for /feed/[handle] and reserved /feed/u/[handle]', () => {
    registerSocialMemberLayoutView()
    for (const path of ['/feed/demo', '/en/feed/demo', '/feed/u/people', '/en/feed/u/people?x=1#y']) {
      assert.equal(preferLayoutPageKey(path, feedPageKey(path)), MEMBER_KEY, path)
    }
  })

  it('clears the member page key when Social boot is disabled', async () => {
    registerSocialMemberLayoutView()
    await bootSocial({ isEnabled: async () => false })
    assert.equal(preferLayoutPageKey('/feed/demo', 'feed'), 'feed')
  })
})
