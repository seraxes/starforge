import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  MARKETPLACE_ACCOUNT_REGISTRY,
  MARKETPLACE_ACCOUNT_TABLE_NAMES,
  createAccountMemory,
  listRegisteredMarketplaceAccountTables,
  listSfMarketplaceTablesFromSchemaSource,
} from './account'

const schemaPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../src/modules/marketplace/schema.ts')

function sampleListing(
  overrides: Partial<Parameters<typeof createAccountMemory>[0]> = {},
) {
  void overrides
  const now = new Date('2026-11-28T12:00:00.000Z')
  return {
    id: 'lst-1',
    sellerUserId: 'alice',
    categoryId: 'cat-1',
    title: 'Bike',
    description: 'Nice bike',
    priceMinor: 10000,
    currency: 'HUF',
    quantity: 1,
    condition: 'used' as const,
    status: 'active' as const,
    areaLabel: '',
    latitude: null,
    longitude: null,
    expiresAt: null,
    soldToUserId: null,
    mediaIds: [] as string[],
    createdAt: now,
    updatedAt: now,
  }
}

describe('marketplace account doors', () => {
  it('export returns this user’s rows; hide keeps rows; purge removes them', () => {
    const now = () => new Date('2026-11-28T12:00:00.000Z')
    const mem = createAccountMemory({ now })
    mem.seedListing(sampleListing())
    mem.seedSave({
      id: 'save-1',
      userId: 'alice',
      listingId: 'lst-1',
      createdAt: now(),
      updatedAt: now(),
    })

    const exported = mem.exportOwn('alice')
    assert.ok(exported)
    assert.equal(exported!.tables.sf_marketplace_listings.length, 1)
    assert.equal(exported!.tables.sf_marketplace_saves.length, 1)

    const before = mem.countOwnedListings('alice')
    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    assert.equal(mem.countOwnedListings('alice'), before)
    assert.equal(mem.bag.listings.get('lst-1')?.status, 'hidden')

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedListings('alice'), 0)
    assert.equal(mem.bag.saves.size, 0)
  })

  it('staff hide stays refused and the member path never purges', () => {
    const now = () => new Date('2026-11-28T13:00:00.000Z')
    let purgeCalls = 0
    let hideCalls = 0
    const mem = createAccountMemory({
      now,
      onPurge: () => {
        purgeCalls += 1
      },
      onHide: () => {
        hideCalls += 1
      },
    })
    mem.seedListing(sampleListing())

    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    assert.equal(hideCalls, 1)
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedListings('alice'), 1)
    assert.equal(mem.bag.listings.get('lst-1')?.status, 'hidden')

    const staff = mem.hideOwned({ userId: 'staff-1', isStaff: true })
    assert.deepEqual(staff, { ok: false, reason: 'staff_account' })
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedListings('alice'), 1)
  })

  it('purge leaves a Social table untouched', () => {
    const now = () => new Date('2026-11-28T14:00:00.000Z')
    const socialPosts = new Map([
      [
        'post-1',
        {
          id: 'post-1',
          authorUserId: 'alice',
          body: 'hello',
        },
      ],
    ])
    const mem = createAccountMemory({ now })
    mem.seedListing(sampleListing())

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedListings('alice'), 0)
    assert.equal(socialPosts.size, 1)
    assert.equal(socialPosts.get('post-1')?.authorUserId, 'alice')
  })

  it('every sf_marketplace_* table in schema.ts is in the registry', () => {
    const source = readFileSync(schemaPath, 'utf8')
    const fromSchema = listSfMarketplaceTablesFromSchemaSource(source)
    const registered = listRegisteredMarketplaceAccountTables().slice().sort()
    assert.deepEqual(fromSchema, registered)
    assert.deepEqual([...MARKETPLACE_ACCOUNT_TABLE_NAMES].sort(), registered)
    for (const table of fromSchema) {
      const handlers = MARKETPLACE_ACCOUNT_REGISTRY.find((row) => row.table === table)
      assert.ok(handlers, `missing registry entry for ${table}`)
      assert.equal(typeof handlers!.exportRows, 'function')
      assert.equal(typeof handlers!.hide, 'function')
      assert.equal(typeof handlers!.purge, 'function')
    }
  })
})
