import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  defaultSocialSearchConfig,
  readSocialSearchConfig,
} from './social-search-config'

describe('readSocialSearchConfig', () => {
  it('returns an empty heading for empty config (success path)', () => {
    const defaults = defaultSocialSearchConfig()
    assert.equal(defaults.heading, '')
    assert.deepEqual(readSocialSearchConfig(undefined), defaults)
    assert.deepEqual(readSocialSearchConfig({}), defaults)
    assert.deepEqual(readSocialSearchConfig({ heading: 'Find' }), { heading: 'Find' })
  })

  it('falls back when heading is not a string (failure path)', () => {
    assert.deepEqual(readSocialSearchConfig({ heading: 4 }), { heading: '' })
    assert.deepEqual(readSocialSearchConfig({ heading: null }), { heading: '' })
  })
})
