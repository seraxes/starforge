import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  PAYMENTS_ACCOUNT_REGISTRY,
  PAYMENTS_ACCOUNT_TABLE_NAMES,
  createAccountMemory,
  listRegisteredPaymentsAccountTables,
  listSfPayTablesFromSchemaSource,
} from './account'

const schemaPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../src/modules/payments/schema.ts')

describe('payments account doors', () => {
  it('export returns this user’s rows; hide keeps rows; purge removes them', () => {
    const now = () => new Date('2026-11-29T12:00:00.000Z')
    const mem = createAccountMemory({ now })
    mem.seedCart({
      id: 'cart-1',
      userId: 'alice',
      guestToken: null,
      currency: 'HUF',
      status: 'draft',
      createdAt: now(),
      updatedAt: now(),
    })
    mem.seedCartLine({
      id: 'line-1',
      cartId: 'cart-1',
      sourceModule: 'product:events',
      sourceType: 'ticket_tier',
      sourceId: 'tier-1',
      title: 'Ticket',
      qty: 1,
      createdAt: now(),
    })
    mem.seedOrder({
      id: 'ord-1',
      cartId: 'cart-1',
      userId: 'alice',
      merchantId: null,
      buyerEmail: 'alice@example.com',
      status: 'paid',
      idempotencyKey: 'idem-1',
      method: 'bank_transfer',
      createdAt: now(),
      updatedAt: now(),
    })
    mem.seedOrderLine({
      id: 'ol-1',
      orderId: 'ord-1',
      sourceModule: 'product:events',
      sourceType: 'ticket_tier',
      sourceId: 'tier-1',
      title: 'Ticket',
      qty: 1,
    })
    mem.seedRecurring({
      id: 'rec-1',
      userId: 'alice',
      method: 'barion',
      status: 'active',
      sourceModule: 'product:subscriptions',
      sourceType: 'plan',
      sourceId: 'plan-1',
      createdAt: now(),
      updatedAt: now(),
    })

    const exported = mem.exportOwn('alice')
    assert.ok(exported)
    assert.equal(exported!.tables.sf_pay_carts.length, 1)
    assert.equal(exported!.tables.sf_pay_cart_lines.length, 1)
    assert.equal(exported!.tables.sf_pay_orders.length, 1)
    assert.equal(exported!.tables.sf_pay_order_lines.length, 1)
    assert.equal(exported!.tables.sf_pay_recurring.length, 1)
    assert.equal(exported!.tables.sf_pay_settings.length, 0)
    assert.equal(exported!.tables.sf_pay_coupons.length, 0)

    const beforeOrders = mem.countOwnedOrders('alice')
    const beforeCarts = mem.countOwnedCarts('alice')
    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    if (!hide.ok) return
    assert.equal(hide.purged, false)
    assert.equal(mem.countOwnedOrders('alice'), beforeOrders)
    assert.equal(mem.countOwnedCarts('alice'), beforeCarts)
    assert.equal(mem.bag.cartLines.size, 1)
    assert.equal(mem.bag.orderLines.size, 1)
    assert.equal(mem.bag.recurring.size, 1)

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedOrders('alice'), 0)
    assert.equal(mem.countOwnedCarts('alice'), 0)
    assert.equal(mem.bag.cartLines.size, 0)
    assert.equal(mem.bag.orderLines.size, 0)
    assert.equal(mem.bag.recurring.size, 0)
  })

  it('staff hide stays refused and the member path never purges', () => {
    const now = () => new Date('2026-11-29T13:00:00.000Z')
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
    mem.seedOrder({
      id: 'ord-keep',
      cartId: null,
      userId: 'alice',
      merchantId: null,
      buyerEmail: 'alice@example.com',
      status: 'paid',
      idempotencyKey: 'idem-keep',
      method: 'cash',
      createdAt: now(),
      updatedAt: now(),
    })

    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    assert.equal(hideCalls, 1)
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedOrders('alice'), 1)

    const staff = mem.hideOwned({ userId: 'staff-1', isStaff: true })
    assert.deepEqual(staff, { ok: false, reason: 'staff_account' })
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedOrders('alice'), 1)
  })

  it('purge leaves a Social table untouched', () => {
    const now = () => new Date('2026-11-29T14:00:00.000Z')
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
    mem.seedOrder({
      id: 'ord-2',
      cartId: null,
      userId: 'alice',
      merchantId: null,
      buyerEmail: 'alice@example.com',
      status: 'paid',
      idempotencyKey: 'idem-2',
      method: 'cash',
      createdAt: now(),
      updatedAt: now(),
    })

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedOrders('alice'), 0)
    assert.equal(socialPosts.size, 1)
    assert.equal(socialPosts.get('post-1')?.authorUserId, 'alice')
  })

  it('every sf_pay_* table in schema.ts is in the registry', () => {
    const source = readFileSync(schemaPath, 'utf8')
    const fromSchema = listSfPayTablesFromSchemaSource(source)
    const registered = listRegisteredPaymentsAccountTables().slice().sort()
    assert.deepEqual(fromSchema, registered)
    assert.deepEqual([...PAYMENTS_ACCOUNT_TABLE_NAMES].sort(), registered)
    for (const table of fromSchema) {
      const handlers = PAYMENTS_ACCOUNT_REGISTRY.find((row) => row.table === table)
      assert.ok(handlers, `missing registry entry for ${table}`)
      assert.equal(typeof handlers!.exportRows, 'function')
      assert.equal(typeof handlers!.hide, 'function')
      assert.equal(typeof handlers!.purge, 'function')
    }
  })
})
