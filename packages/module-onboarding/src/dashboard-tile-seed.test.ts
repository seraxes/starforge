import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { planEnsureSeededDashboardTiles } from './dashboard-tile-seed'

const ACTIVE_ID = 'status_active'
const RECRUITING_ID = 'status_recruiting'

describe('onboarding dashboard tile seed — insert missing urls', () => {
  it('plans both tiles when urls are absent and an active status id is present', () => {
    const plan = planEnsureSeededDashboardTiles({
      existingUrls: [],
      activeStatusId: ACTIVE_ID,
      maxSortOrder: 4,
    })

    assert.equal(plan.tilesToInsert.length, 2)
    assert.deepEqual(
      plan.tilesToInsert.map((tile) => tile.url),
      ['/account/requests', '/account/items'],
    )

    const requests = plan.tilesToInsert[0]
    assert.ok(requests)
    assert.equal(requests.title, 'My requests')
    assert.equal(requests.url, '/account/requests')
    assert.equal(requests.icon, '')
    assert.equal(requests.published, true)
    assert.equal(requests.staffOnly, false)
    assert.deepEqual(requests.statusIds, [ACTIVE_ID])
    assert.equal(requests.sortOrder, 5)

    const items = plan.tilesToInsert[1]
    assert.ok(items)
    assert.equal(items.title, 'My items')
    assert.equal(items.url, '/account/items')
    assert.equal(items.icon, '')
    assert.equal(items.published, true)
    assert.equal(items.staffOnly, false)
    assert.deepEqual(items.statusIds, [ACTIVE_ID])
    assert.equal(items.sortOrder, 6)
  })

  it('leaves an existing /account/requests tile alone and inserts only My items', () => {
    const plan = planEnsureSeededDashboardTiles({
      existingUrls: ['/account/requests'],
      activeStatusId: ACTIVE_ID,
      maxSortOrder: 2,
    })

    assert.equal(plan.tilesToInsert.length, 1)
    assert.equal(plan.tilesToInsert[0]?.url, '/account/items')
    assert.equal(plan.tilesToInsert[0]?.title, 'My items')
    assert.equal('tilesToUpdate' in plan, false)
  })

  it('does not rewrite an existing tile when title or status list would differ', () => {
    const plan = planEnsureSeededDashboardTiles({
      existingUrls: [' /account/requests ', '/account/items'],
      activeStatusId: ACTIVE_ID,
      maxSortOrder: 10,
    })
    assert.deepEqual(plan.tilesToInsert, [])
  })

  it('plans nothing when the active status id is missing', () => {
    const plan = planEnsureSeededDashboardTiles({
      existingUrls: [],
      activeStatusId: '   ',
      maxSortOrder: 0,
    })
    assert.deepEqual(plan.tilesToInsert, [])
  })

  it('puts only the active status id on statusIds, never recruiting', () => {
    const plan = planEnsureSeededDashboardTiles({
      existingUrls: [],
      activeStatusId: ACTIVE_ID,
      maxSortOrder: -1,
    })
    assert.equal(plan.tilesToInsert.length, 2)
    for (const tile of plan.tilesToInsert) {
      assert.deepEqual(tile.statusIds, [ACTIVE_ID])
      assert.equal(tile.statusIds.includes(RECRUITING_ID), false)
    }
  })
})
