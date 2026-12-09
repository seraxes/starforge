import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  defaultSocialPagesConfig,
  readSocialPagesConfig,
  SOCIAL_PAGES_PARTICLE_LIMIT_MAX,
} from './social-pages-config'

describe('readSocialPagesConfig', () => {
  it('defaults to viewer liked pages with images on and five shown', () => {
    const cfg = readSocialPagesConfig(undefined)
    assert.equal(cfg.source, 'viewer')
    assert.equal(cfg.showImages, true)
    assert.equal(cfg.limit, 5)
  })

  it('accepts all directory scope', () => {
    const cfg = readSocialPagesConfig({ source: 'all', heading: 'Explore' })
    assert.equal(cfg.source, 'all')
    assert.equal(cfg.heading, 'Explore')
  })

  it('clamps pages shown to 1–20', () => {
    assert.equal(readSocialPagesConfig({ limit: 20 }).limit, 20)
    assert.equal(readSocialPagesConfig({ limit: 21 }).limit, SOCIAL_PAGES_PARTICLE_LIMIT_MAX)
    assert.equal(readSocialPagesConfig({ limit: 999 }).limit, SOCIAL_PAGES_PARTICLE_LIMIT_MAX)
    assert.equal(readSocialPagesConfig({ limit: 0 }).limit, defaultSocialPagesConfig().limit)
  })
})
