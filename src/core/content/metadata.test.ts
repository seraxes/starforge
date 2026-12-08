import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { buildSiteDefaultMetadata } from './metadata'

describe('buildSiteDefaultMetadata', () => {
  it('builds title template, description, robots, and OG from Chrome SEO fields', () => {
    const meta = buildSiteDefaultMetadata({
      siteName: 'Airsoft Nexus',
      defaultDescription: 'Fields and community.',
      defaultOgImage: '/media/og.png',
      robotsMeta: 'noindex, nofollow',
    })

    assert.deepEqual(meta.title, {
      default: 'Airsoft Nexus',
      template: '%s — Airsoft Nexus',
    })
    assert.equal(meta.description, 'Fields and community.')
    assert.equal(meta.robots, 'noindex, nofollow')
    assert.equal(meta.openGraph?.siteName, 'Airsoft Nexus')
    assert.equal(meta.openGraph?.description, 'Fields and community.')
    assert.equal(meta.openGraph?.type, 'website')
    assert.ok(Array.isArray(meta.openGraph?.images))
    assert.equal(meta.twitter?.card, 'summary_large_image')
  })

  it('falls back to Starforge and omits empty description / OG / robots', () => {
    const meta = buildSiteDefaultMetadata({
      siteName: '  ',
      defaultDescription: '',
      defaultOgImage: '',
      robotsMeta: '',
    })

    assert.deepEqual(meta.title, {
      default: 'Starforge',
      template: '%s — Starforge',
    })
    assert.equal(meta.description, undefined)
    assert.equal(meta.robots, undefined)
    assert.equal(meta.openGraph?.images, undefined)
    assert.equal(meta.twitter?.card, 'summary')
  })
})
