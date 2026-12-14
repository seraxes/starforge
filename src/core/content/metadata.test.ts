import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { buildSiteDefaultMetadata } from './metadata'

function twitterCard(meta: { twitter?: object | null }): string | undefined {
  const twitter = meta.twitter
  if (!twitter || !('card' in twitter)) return undefined
  const card = (twitter as { card?: unknown }).card
  return typeof card === 'string' ? card : undefined
}

function openGraphType(meta: { openGraph?: object | null }): string | undefined {
  const og = meta.openGraph
  if (!og || !('type' in og)) return undefined
  const kind = (og as { type?: unknown }).type
  return typeof kind === 'string' ? kind : undefined
}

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
    assert.equal(openGraphType(meta), 'website')
    assert.ok(Array.isArray(meta.openGraph?.images))
    assert.equal(twitterCard(meta), 'summary_large_image')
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
    assert.equal(twitterCard(meta), 'summary')
  })
})
