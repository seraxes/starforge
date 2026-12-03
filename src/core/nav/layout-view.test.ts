import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  isLayoutPatternHref,
  matchLayoutPageKey,
  pageKeyForLayoutPattern,
  pageKeyForModuleHref,
  preferLayoutPageKey,
  publicModuleNavHref,
  registerLayoutPathMatcher,
  unregisterLayoutPathMatcher,
} from './layout-view'

const MEMBER_KEY = 'feed/[handle]'

after(() => {
  unregisterLayoutPathMatcher(MEMBER_KEY)
})

const exactPageKey = (href: string) =>
  href === '/feed' || href === '/feed/people' ? 'feed' : null

describe('layout pattern page keys', () => {
  it('keeps an exact module href on the caller page key', () => {
    assert.equal(isLayoutPatternHref('/feed/people'), false)
    assert.equal(pageKeyForLayoutPattern('/feed/people'), null)
    assert.equal(pageKeyForModuleHref('/feed/people', exactPageKey), 'feed')
    assert.equal(pageKeyForModuleHref('/feed', exactPageKey), 'feed')
    assert.equal(publicModuleNavHref('/feed/people'), '/feed/people')
  })

  it('uses the pattern as the page key and not as a public link', () => {
    assert.equal(isLayoutPatternHref('/feed/[handle]'), true)
    assert.equal(pageKeyForLayoutPattern('/feed/[handle]'), MEMBER_KEY)
    assert.equal(pageKeyForModuleHref('/feed/[handle]', exactPageKey), MEMBER_KEY)
    assert.equal(publicModuleNavHref('/feed/[handle]'), null)
    assert.equal(publicModuleNavHref(''), null)
  })

  it('returns null when no matcher accepts the path', () => {
    unregisterLayoutPathMatcher(MEMBER_KEY)
    assert.equal(matchLayoutPageKey('/feed/demo'), null)
    assert.equal(matchLayoutPageKey('/feed/people'), null)
    assert.equal(matchLayoutPageKey(null), null)
    assert.equal(matchLayoutPageKey(''), null)
  })

  it('returns the pattern page key when a matcher accepts the path', () => {
    registerLayoutPathMatcher(MEMBER_KEY, (pathname) => pathname === '/feed/demo')
    assert.equal(matchLayoutPageKey('/feed/demo'), MEMBER_KEY)
    assert.equal(matchLayoutPageKey('/feed/people'), null)
  })

  it('skips a matcher that throws', () => {
    registerLayoutPathMatcher(MEMBER_KEY, () => {
      throw new Error('boom')
    })
    assert.equal(matchLayoutPageKey('/feed/demo'), null)
    assert.equal(preferLayoutPageKey('/feed/demo', 'feed'), 'feed')
  })

  it('prefers the pattern page key over the exact page key', () => {
    registerLayoutPathMatcher(MEMBER_KEY, (pathname) => pathname === '/feed/demo')
    assert.equal(preferLayoutPageKey('/feed/demo', 'feed'), MEMBER_KEY)
    assert.equal(preferLayoutPageKey('/feed/people', 'feed'), 'feed')
  })

  it('wires the pattern into nav outline assignment and the public page key', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const outline = readFileSync(join(here, 'outline-assign.ts'), 'utf8')
    const root = readFileSync(join(here, 'root.ts'), 'utf8')
    const resolve = readFileSync(join(here, 'resolve.ts'), 'utf8')
    assert.match(outline, /pageKeyForModuleHref\(view\.href, pageKeyFromPathname\)/)
    assert.match(root, /await ensureLayoutPathMatchers\(\)/)
    assert.match(root, /preferLayoutPageKey\(pathname, pageKeyFromPathname\(pathname\)\)/)
    assert.match(root, /isLayoutPatternHref\(href\)/)
    assert.match(resolve, /publicModuleNavHref\(moduleHref\)/)
  })
})
