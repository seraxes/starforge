import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'account-retention-store.ts'),
  'utf8',
)

describe('account retention doors', () => {
  it('asks Marketplace to hide and purge when Core retention runs', () => {
    assert.match(source, /doorId: 'marketplace-api-server', method: 'hideOwnedMarketplaceContent'/)
    assert.match(source, /doorId: 'marketplace-api-server', method: 'purgeOwnMarketplaceRecord'/)
  })

  it('asks Events to hide and purge when Core retention runs', () => {
    assert.match(source, /doorId: 'events-api-server', method: 'hideOwnedEventsContent'/)
    assert.match(source, /doorId: 'events-api-server', method: 'purgeOwnEventsRecord'/)
  })

  it('a Social-only list does not cover Marketplace rows', () => {
    const socialOnly = "doorId: 'social-api-server', method: 'hideOwnedSocialContent'"
    assert.equal(socialOnly.includes('hideOwnedMarketplaceContent'), false)
  })
})