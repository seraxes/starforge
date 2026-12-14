/**
 * Postgres integration tests for product:payments CHECK constraints and race paths.
 * Run: npm run test:db (after npm run db:migrate).
 */
import 'dotenv/config'

import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, describe, it } from 'node:test'

import { eq } from 'drizzle-orm'

import { db } from '@/core/db'
import { recordCouponRedemption } from '@seraxes/module-payments/coupons'
import { sfPayCouponRedemptions, sfPayCoupons, sfPayOrders } from '@/modules/payments/schema'

function uid(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '')}`
}

function dbErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const cause = error.cause instanceof Error ? error.cause.message : ''
  return `${error.message} ${cause}`.toLowerCase()
}

async function expectDbFailure(run: () => Promise<unknown>, pattern: RegExp): Promise<void> {
  try {
    await run()
    assert.fail('expected database operation to fail')
  } catch (error) {
    assert.match(dbErrorMessage(error), pattern)
  }
}

async function insertMinimalOrder(orderId: string, idempotencyKey: string): Promise<void> {
  await db.insert(sfPayOrders).values({
    id: orderId,
    method: 'cash',
    idempotencyKey,
    status: 'checkout_pending',
  })
}

async function insertSingleUseCoupon(couponId: string, code: string): Promise<void> {
  await db.insert(sfPayCoupons).values({
    id: couponId,
    code,
    discountValue: 10,
    discountMode: 'percent',
    usageLimit: 1,
    usedCount: 0,
    currency: 'HUF',
    active: true,
  })
}

async function deleteCouponGraph(couponId: string, orderIds: string[]): Promise<void> {
  await db.delete(sfPayCouponRedemptions).where(eq(sfPayCouponRedemptions.couponId, couponId))
  for (const orderId of orderIds) {
    await db.delete(sfPayOrders).where(eq(sfPayOrders.id, orderId))
  }
  await db.delete(sfPayCoupons).where(eq(sfPayCoupons.id, couponId))
}

describe('payments db — single-use coupon', () => {
  it('success: first redemption bumps used_count to 1', async () => {
    const couponId = uid('cpn')
    const code = `DB${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`
    const orderId = uid('ord')
    await insertSingleUseCoupon(couponId, code)
    await insertMinimalOrder(orderId, uid('idem'))

    try {
      await recordCouponRedemption({ couponId, orderId, discountMinor: 500 })
      const [coupon] = await db.select().from(sfPayCoupons).where(eq(sfPayCoupons.id, couponId)).limit(1)
      const redemptions = await db
        .select()
        .from(sfPayCouponRedemptions)
        .where(eq(sfPayCouponRedemptions.couponId, couponId))
      assert.equal(coupon?.usedCount, 1)
      assert.equal(redemptions.length, 1)
      assert.equal(redemptions[0]?.orderId, orderId)
    } finally {
      await deleteCouponGraph(couponId, [orderId])
    }
  })

  it('failure: CHECK rejects used_count above usage_limit', async () => {
    const couponId = uid('cpn')
    const code = `DB${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`
    await insertSingleUseCoupon(couponId, code)

    try {
      await expectDbFailure(
        () =>
          db
            .update(sfPayCoupons)
            .set({ usedCount: 2 })
            .where(eq(sfPayCoupons.id, couponId)),
        /check|violates|constraint/,
      )
    } finally {
      await deleteCouponGraph(couponId, [])
    }
  })

  it('two overlapping redemptions leave one winner', async () => {
    const couponId = uid('cpn')
    const code = `DB${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`
    const orderA = uid('ord')
    const orderB = uid('ord')
    await insertSingleUseCoupon(couponId, code)
    await insertMinimalOrder(orderA, uid('idem'))
    await insertMinimalOrder(orderB, uid('idem'))

    try {
      await Promise.all([
        recordCouponRedemption({ couponId, orderId: orderA, discountMinor: 500 }),
        recordCouponRedemption({ couponId, orderId: orderB, discountMinor: 500 }),
      ])

      const redemptions = await db
        .select()
        .from(sfPayCouponRedemptions)
        .where(eq(sfPayCouponRedemptions.couponId, couponId))
      const [coupon] = await db.select().from(sfPayCoupons).where(eq(sfPayCoupons.id, couponId)).limit(1)

      assert.equal(redemptions.length, 1)
      assert.equal(coupon?.usedCount, 1)
      assert.ok(
        redemptions[0]?.orderId === orderA || redemptions[0]?.orderId === orderB,
        'winner must be one of the two orders',
      )
    } finally {
      await deleteCouponGraph(couponId, [orderA, orderB])
    }
  })
})

describe('payments db — order idempotency key', () => {
  it('success: inserts an order with a non-empty idempotency key', async () => {
    const orderId = uid('ord')
    const idempotencyKey = `checkout:${randomUUID()}`
    await insertMinimalOrder(orderId, idempotencyKey)
    try {
      const [row] = await db.select().from(sfPayOrders).where(eq(sfPayOrders.id, orderId)).limit(1)
      assert.equal(row?.idempotencyKey, idempotencyKey)
    } finally {
      await db.delete(sfPayOrders).where(eq(sfPayOrders.id, orderId))
    }
  })

  it('failure: unique idempotency_key rejects a second order', async () => {
    const idempotencyKey = `dup:${randomUUID()}`
    const orderA = uid('ord')
    const orderB = uid('ord')
    await insertMinimalOrder(orderA, idempotencyKey)

    try {
      await expectDbFailure(
        () =>
          db.insert(sfPayOrders).values({
            id: orderB,
            method: 'cash',
            idempotencyKey,
            status: 'checkout_pending',
          }),
        /unique|duplicate|violates/,
      )
      const rows = await db.select().from(sfPayOrders).where(eq(sfPayOrders.idempotencyKey, idempotencyKey))
      assert.equal(rows.length, 1)
      assert.equal(rows[0]?.id, orderA)
    } finally {
      await db.delete(sfPayOrders).where(eq(sfPayOrders.id, orderA))
    }
  })

  it('failure: CHECK rejects blank idempotency_key', async () => {
    const orderId = uid('ord')
    await expectDbFailure(
      () =>
        db.insert(sfPayOrders).values({
          id: orderId,
          method: 'cash',
          idempotencyKey: '   ',
          status: 'checkout_pending',
        }),
      /check|violates|constraint/,
    )
  })
})

after(async () => {
  const { pool } = await import('@/core/db')
  await pool.end()
})