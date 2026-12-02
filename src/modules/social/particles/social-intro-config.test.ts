import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { memberHandleFromPathname } from '../member-profile'
import {
  defaultSocialIntroConfig,
  readSocialIntroConfig,
} from './social-intro-config'

describe('readSocialIntroConfig', () => {
  it('returns an empty heading for empty config', () => {
    const defaults = defaultSocialIntroConfig()
    assert.equal(defaults.heading, '')
    assert.deepEqual(readSocialIntroConfig({}), defaults)
    assert.deepEqual(readSocialIntroConfig(undefined), defaults)
  })

  it('keeps a valid heading', () => {
    assert.deepEqual(readSocialIntroConfig({ heading: 'About' }), {
      heading: 'About',
    })
  })
})

describe('social-intro route member (H2)', () => {
  it('resolves a member path to the handle the page would load — success', () => {
    assert.equal(memberHandleFromPathname('/feed/demo'), 'demo')
    assert.equal(memberHandleFromPathname('/en/feed/u/people'), 'people')
  })

  it('returns null for /feed/people — failure', () => {
    assert.equal(memberHandleFromPathname('/feed/people'), null)
  })
})
