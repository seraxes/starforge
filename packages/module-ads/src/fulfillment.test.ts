import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  buyerMayAdvertise,
  decideAdsPayment,
  nextCreditBalance,
  quoteAdsPackage,
} from './fulfillment'

const organizer = {
  id: 'per-1',
  status: 'active',
  subject: 'advertisement',
  audience: 'organizer',
}

describe('ads fulfillment', () => {
  it('goes live once for an entitled buyer and takes the card down on refund or expire', () => {
    assert.equal(buyerMayAdvertise([organizer], ['per-1']), true)
    const paid = decideAdsPayment({
      hookStatus: 'paid',
      entitled: true,
      socialEnabled: true,
      campaignStatus: 'pending',
      creditGrant: 10,
    })
    assert.deepEqual(paid, { action: 'go_live', creditDelta: 10, visible: true })
    assert.equal(nextCreditBalance(0, paid.action === 'go_live' ? paid.creditDelta : 0), 10)

    const again = decideAdsPayment({
      hookStatus: 'paid',
      entitled: true,
      socialEnabled: true,
      campaignStatus: 'live',
      creditGrant: 10,
    })
    assert.deepEqual(again, { action: 'leave' })

    const refund = decideAdsPayment({
      hookStatus: 'refunded',
      entitled: true,
      socialEnabled: true,
      campaignStatus: 'live',
      creditGrant: 10,
    })
    assert.deepEqual(refund, { action: 'take_down', creditDelta: -10, visible: false })
    assert.equal(nextCreditBalance(10, -10), 0)
    assert.equal(nextCreditBalance(4, -10), 0)

    const expireLive = decideAdsPayment({
      hookStatus: 'expired',
      entitled: true,
      socialEnabled: true,
      campaignStatus: 'live',
      creditGrant: 10,
    })
    assert.deepEqual(expireLive, { action: 'take_down', creditDelta: -10, visible: false })

    const refundAgain = decideAdsPayment({
      hookStatus: 'refunded',
      entitled: true,
      socialEnabled: true,
      campaignStatus: 'offline',
      creditGrant: 10,
    })
    assert.deepEqual(refundAgain, { action: 'leave' })

    const expireAgain = decideAdsPayment({
      hookStatus: 'expired',
      entitled: true,
      socialEnabled: true,
      campaignStatus: 'offline',
      creditGrant: 10,
    })
    assert.deepEqual(expireAgain, { action: 'leave' })
  })

  it('refuses a buyer without an advertisement entitlement and does not publish', () => {
    assert.equal(
      buyerMayAdvertise(
        [{ id: 'shop', status: 'active', subject: 'advertisement', audience: 'shop' }],
        ['shop'],
      ),
      false,
    )
    assert.equal(buyerMayAdvertise([organizer], []), false)
    const refused = decideAdsPayment({
      hookStatus: 'paid',
      entitled: false,
      socialEnabled: true,
      campaignStatus: 'pending',
      creditGrant: 10,
    })
    assert.deepEqual(refused, { action: 'refuse', reason: 'not_entitled' })

    const socialOff = decideAdsPayment({
      hookStatus: 'paid',
      entitled: true,
      socialEnabled: false,
      campaignStatus: 'pending',
      creditGrant: 10,
    })
    assert.deepEqual(socialOff, { action: 'refuse', reason: 'social_off' })

    const expirePending = decideAdsPayment({
      hookStatus: 'expired',
      entitled: true,
      socialEnabled: true,
      campaignStatus: 'pending',
      creditGrant: 10,
    })
    assert.deepEqual(expirePending, { action: 'leave' })

    assert.deepEqual(quoteAdsPackage(null), { ok: false, reason: 'missing' })
    assert.deepEqual(quoteAdsPackage({ price: 0, active: true }), {
      ok: false,
      reason: 'unpriced',
    })
    assert.deepEqual(quoteAdsPackage({ price: 12, active: true }), {
      ok: true,
      priceMajor: 12,
    })
  })
})
