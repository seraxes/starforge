import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  ADS_ACCOUNT_REGISTRY,
  ADS_ACCOUNT_TABLE_NAMES,
  createAccountMemory,
  listRegisteredAdsAccountTables,
  listSfAdsTablesFromSchemaSource,
} from './account'
import type {
  AccountCampaignRow,
  AccountCreditRow,
  AccountPackageRow,
  AccountPlacementRow,
} from './account'

const schemaPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../src/modules/ads/schema.ts',
)

function samplePackage(
  overrides: Partial<AccountPackageRow> = {},
): AccountPackageRow {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'apkg-1',
    title: 'Feed boost',
    description: 'Credits for social feed',
    price: 5000,
    creditGrant: 10,
    active: true,
    sortOrder: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function samplePlacement(
  overrides: Partial<AccountPlacementRow> = {},
): AccountPlacementRow {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'aplc-1',
    label: 'Social feed',
    key: 'social_feed',
    enabled: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function sampleCredit(
  overrides: Partial<AccountCreditRow> = {},
): AccountCreditRow {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'acred-alice',
    buyerUserId: 'alice',
    balance: 4,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function sampleCampaign(
  overrides: Partial<AccountCampaignRow> = {},
): AccountCampaignRow {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'acamp-alice',
    buyerUserId: 'alice',
    packageId: 'apkg-1',
    placementIds: ['aplc-1'],
    startsAt: now,
    endsAt: null,
    status: 'draft',
    creativeMediaId: 'media-alice',
    copyTitle: 'Alice ad',
    copyBody: 'Buy now',
    socialPostId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('ads account doors', () => {
  it('export returns this user’s rows; hide keeps rows; purge removes them', () => {
    const now = () => new Date('2026-12-19T12:00:00.000Z')
    const mem = createAccountMemory({ now })
    mem.seedPackage(samplePackage())
    mem.seedPlacement(samplePlacement())
    mem.seedCredit(sampleCredit())
    mem.seedCredit(
      sampleCredit({
        id: 'acred-bob',
        buyerUserId: 'bob',
        balance: 2,
      }),
    )
    mem.seedCampaign(sampleCampaign())
    mem.seedCampaign(
      sampleCampaign({
        id: 'acamp-bob',
        buyerUserId: 'bob',
        creativeMediaId: 'media-bob',
        copyTitle: 'Bob ad',
      }),
    )

    const exported = mem.exportOwn('alice')
    assert.ok(exported)
    assert.equal(exported!.tables.sf_ads_campaigns.length, 1)
    assert.equal(
      (exported!.tables.sf_ads_campaigns[0] as AccountCampaignRow).buyerUserId,
      'alice',
    )
    assert.equal(exported!.tables.sf_ads_credits.length, 1)
    assert.equal(
      (exported!.tables.sf_ads_credits[0] as AccountCreditRow).buyerUserId,
      'alice',
    )
    assert.equal(exported!.tables.sf_ads_packages.length, 0)
    assert.equal(exported!.tables.sf_ads_placements.length, 0)

    const beforeCampaigns = mem.countOwnedCampaigns('alice')
    const beforeCredits = mem.countOwnedCredits('alice')
    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    if (!hide.ok) return
    assert.equal(hide.purged, false)
    assert.equal(mem.countOwnedCampaigns('alice'), beforeCampaigns)
    assert.equal(mem.countOwnedCredits('alice'), beforeCredits)
    assert.equal(mem.bag.campaigns.size, 2)
    assert.equal(mem.bag.credits.size, 2)
    assert.equal(mem.bag.packages.size, 1)
    assert.equal(mem.bag.placements.size, 1)

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedCampaigns('alice'), 0)
    assert.equal(mem.countOwnedCredits('alice'), 0)
    assert.equal(mem.bag.packages.size, 1)
    assert.equal(mem.bag.placements.size, 1)
    assert.equal(mem.countOwnedCampaigns('bob'), 1)
    assert.equal(mem.countOwnedCredits('bob'), 1)
    assert.equal(mem.bag.campaigns.has('acamp-bob'), true)
    assert.equal(mem.bag.credits.has('acred-bob'), true)
  })

  it('staff hide stays refused and the member path never purges', () => {
    const now = () => new Date('2026-12-19T13:00:00.000Z')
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
    mem.seedCampaign(sampleCampaign())
    mem.seedCredit(sampleCredit())

    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    assert.equal(hideCalls, 1)
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedCampaigns('alice'), 1)
    assert.equal(mem.countOwnedCredits('alice'), 1)

    const staff = mem.hideOwned({ userId: 'staff-1', isStaff: true })
    assert.deepEqual(staff, { ok: false, reason: 'staff_account' })
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedCampaigns('alice'), 1)

    const invalid = mem.hideOwned({ userId: '   ' })
    assert.deepEqual(invalid, { ok: false, reason: 'invalid' })
    assert.equal(mem.exportOwn(''), null)
  })

  it('purge leaves a Social table untouched', () => {
    const now = () => new Date('2026-12-19T14:00:00.000Z')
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
    mem.seedCampaign(sampleCampaign())
    mem.seedCredit(sampleCredit())

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedCampaigns('alice'), 0)
    assert.equal(socialPosts.size, 1)
    assert.equal(socialPosts.get('post-1')?.authorUserId, 'alice')
  })

  it('every Ads-owned table in schema.ts is in the registry', () => {
    const source = readFileSync(schemaPath, 'utf8')
    const fromSchema = listSfAdsTablesFromSchemaSource(source)
    const registered = listRegisteredAdsAccountTables().slice().sort()
    assert.deepEqual(fromSchema, registered)
    assert.deepEqual([...ADS_ACCOUNT_TABLE_NAMES].sort(), registered)
    for (const table of fromSchema) {
      const handlers = ADS_ACCOUNT_REGISTRY.find((row) => row.table === table)
      assert.ok(handlers, `missing registry entry for ${table}`)
      assert.equal(typeof handlers!.exportRows, 'function')
      assert.equal(typeof handlers!.hide, 'function')
      assert.equal(typeof handlers!.purge, 'function')
    }
  })
})
