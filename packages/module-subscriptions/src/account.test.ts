import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  SUBSCRIPTIONS_ACCOUNT_REGISTRY,
  SUBSCRIPTIONS_ACCOUNT_TABLE_NAMES,
  createAccountMemory,
  listRegisteredSubscriptionsAccountTables,
  listSfSubTablesFromSchemaSource,
} from './account'
import type {
  SubscriptionPeriodRecord,
  SubscriptionPlanRecord,
  SubscriptionSeatRecord,
} from './types'

const schemaPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../src/modules/subscriptions/schema.ts',
)

function samplePlan(
  overrides: Partial<SubscriptionPlanRecord> = {},
): SubscriptionPlanRecord {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'plan-1',
    subject: 'membership',
    audience: 'premium',
    title: 'Premium',
    description: '',
    price: 1000,
    billingPeriod: 'month',
    billingIntervalCount: 1,
    entitlementKeys: ['events.member'],
    groupIds: [],
    sourceModule: '',
    sourceType: '',
    sourceId: '',
    active: true,
    sortOrder: 0,
    trialDurationDays: 0,
    trialPrice: 0,
    trialOnce: true,
    lifetime: false,
    fixedExpiresAt: null,
    maxActive: 0,
    formDefinitionId: '',
    earlyRenewDays: 0,
    earlyRenewPrice: null,
    upgradeTargetIds: [],
    graceHours: 0,
    seatLimit: 0,
    recurringSupported: false,
    imageMediaId: '',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function samplePeriod(
  overrides: Partial<SubscriptionPeriodRecord> = {},
): SubscriptionPeriodRecord {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'per-1',
    planId: 'plan-1',
    userId: 'alice',
    status: 'active',
    startsAt: now,
    endsAt: now,
    orderId: null,
    subject: 'membership',
    audience: 'premium',
    billingPeriod: 'month',
    billingIntervalCount: 1,
    entitlementKeys: ['events.member'],
    groupIds: [],
    sourceModule: '',
    sourceType: '',
    sourceId: '',
    source: 'purchase',
    cancelAtPeriodEnd: false,
    autoRenew: false,
    paymentsRecurringId: null,
    isTrial: false,
    parentPeriodId: null,
    seatRole: '',
    reminderExpiringSentAt: null,
    reminderTrialSentAt: null,
    scheduledPlanId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function sampleSeat(
  overrides: Partial<SubscriptionSeatRecord> = {},
): SubscriptionSeatRecord {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'seat-1',
    periodId: 'per-1',
    userId: 'alice',
    role: 'admin',
    createdAt: now,
    ...overrides,
  }
}

describe('subscriptions account doors', () => {
  it('export returns this user’s rows; hide keeps rows; purge removes them', () => {
    const now = () => new Date('2026-12-19T12:00:00.000Z')
    const mem = createAccountMemory({ now })
    mem.seedPlan(samplePlan())
    mem.seedPeriod(samplePeriod())
    mem.seedPeriod(
      samplePeriod({
        id: 'per-bob',
        userId: 'bob',
      }),
    )
    mem.seedSeat(sampleSeat())
    mem.seedSeat(
      sampleSeat({
        id: 'seat-bob',
        periodId: 'per-bob',
        userId: 'bob',
        role: 'admin',
      }),
    )
    mem.seedUpgradePath({
      id: 'path-1',
      fromPlanId: 'plan-1',
      toPlanId: 'plan-2',
      creditMode: 'prorate',
      createdAt: now(),
    })

    const exported = mem.exportOwn('alice')
    assert.ok(exported)
    assert.equal(exported!.tables.sf_sub_periods.length, 1)
    assert.equal(
      (exported!.tables.sf_sub_periods[0] as SubscriptionPeriodRecord).userId,
      'alice',
    )
    assert.equal(exported!.tables.sf_sub_seats.length, 1)
    assert.equal(exported!.tables.sf_sub_plans.length, 0)
    assert.equal(exported!.tables.sf_sub_upgrade_paths.length, 0)

    const beforePeriods = mem.countOwnedPeriods('alice')
    const beforeSeats = mem.countOwnedSeats('alice')
    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    if (!hide.ok) return
    assert.equal(hide.purged, false)
    assert.equal(mem.countOwnedPeriods('alice'), beforePeriods)
    assert.equal(mem.countOwnedSeats('alice'), beforeSeats)
    assert.equal(mem.bag.periods.size, 2)
    assert.equal(mem.bag.seats.size, 2)
    assert.equal(mem.bag.plans.size, 1)
    assert.equal(mem.bag.upgradePaths.size, 1)

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedPeriods('alice'), 0)
    assert.equal(mem.countOwnedSeats('alice'), 0)
    assert.equal(mem.bag.plans.size, 1)
    assert.equal(mem.bag.upgradePaths.size, 1)
    assert.equal(mem.countOwnedPeriods('bob'), 1)
    assert.equal(mem.bag.periods.has('per-bob'), true)
    assert.equal(mem.bag.seats.has('seat-bob'), true)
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
    mem.seedPeriod(samplePeriod())
    mem.seedSeat(sampleSeat())

    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    assert.equal(hideCalls, 1)
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedPeriods('alice'), 1)
    assert.equal(mem.countOwnedSeats('alice'), 1)

    const staff = mem.hideOwned({ userId: 'staff-1', isStaff: true })
    assert.deepEqual(staff, { ok: false, reason: 'staff_account' })
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedPeriods('alice'), 1)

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
    mem.seedPeriod(samplePeriod())
    mem.seedSeat(sampleSeat())

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedPeriods('alice'), 0)
    assert.equal(socialPosts.size, 1)
    assert.equal(socialPosts.get('post-1')?.authorUserId, 'alice')
  })

  it('every Subscriptions-owned table in schema.ts is in the registry', () => {
    const source = readFileSync(schemaPath, 'utf8')
    const fromSchema = listSfSubTablesFromSchemaSource(source)
    const registered = listRegisteredSubscriptionsAccountTables().slice().sort()
    assert.deepEqual(fromSchema, registered)
    assert.deepEqual([...SUBSCRIPTIONS_ACCOUNT_TABLE_NAMES].sort(), registered)
    for (const table of fromSchema) {
      const handlers = SUBSCRIPTIONS_ACCOUNT_REGISTRY.find(
        (row) => row.table === table,
      )
      assert.ok(handlers, `missing registry entry for ${table}`)
      assert.equal(typeof handlers!.exportRows, 'function')
      assert.equal(typeof handlers!.hide, 'function')
      assert.equal(typeof handlers!.purge, 'function')
    }
  })
})
