import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  defaultSocialGroupsConfig,
  readSocialGroupsConfig,
  SOCIAL_GROUPS_PARTICLE_LIMIT_MAX,
} from './social-groups-config'

describe('readSocialGroupsConfig', () => {
  it('defaults to viewer scope with images on and five shown', () => {
    const cfg = readSocialGroupsConfig({})
    assert.equal(cfg.source, 'viewer')
    assert.equal(cfg.showImages, true)
    assert.equal(cfg.limit, 5)
    assert.deepEqual(cfg.scopeIds, [])
  })

  it('reads selected group ids and showImages off', () => {
    const cfg = readSocialGroupsConfig({
      source: 'groups',
      scopeIds: 'g1, g2',
      showImages: false,
      limit: 4,
    })
    assert.equal(cfg.source, 'groups')
    assert.deepEqual(cfg.scopeIds, ['g1', 'g2'])
    assert.equal(cfg.showImages, false)
    assert.equal(cfg.limit, 4)
  })

  it('clamps groups shown to 1–20', () => {
    assert.equal(readSocialGroupsConfig({ limit: 20 }).limit, 20)
    assert.equal(readSocialGroupsConfig({ limit: 21 }).limit, SOCIAL_GROUPS_PARTICLE_LIMIT_MAX)
    assert.equal(readSocialGroupsConfig({ limit: 999 }).limit, SOCIAL_GROUPS_PARTICLE_LIMIT_MAX)
    assert.equal(readSocialGroupsConfig({ limit: 0 }).limit, defaultSocialGroupsConfig().limit)
  })
})
