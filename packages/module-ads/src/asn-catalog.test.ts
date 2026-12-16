import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  ASN_AD_PACKAGE,
  ASN_AD_PLACEMENT,
  ASN_SUBSCRIPTION_PLANS,
  asnCatalogIncludesShopPlan,
} from './asn-catalog'

describe('ASN 1.0 ads and subscription catalog', () => {
  it('prices a Social feed package and the membership, organizer, and advertisement plans', () => {
    assert.equal(ASN_AD_PACKAGE.price > 0, true)
    assert.equal(ASN_AD_PLACEMENT.key, 'social_feed')
    const subjects = new Set(ASN_SUBSCRIPTION_PLANS.map((plan) => plan.subject))
    assert.equal(subjects.has('membership'), true)
    assert.equal(subjects.has('organizer'), true)
    assert.equal(subjects.has('advertisement'), true)
    assert.deepEqual(
      ASN_SUBSCRIPTION_PLANS.filter((plan) => plan.subject === 'advertisement').map(
        (plan) => plan.audience,
      ),
      ['organizer', 'marketplace', 'brand'],
    )
  })

  it('refuses a shop advertisement plan', () => {
    assert.equal(asnCatalogIncludesShopPlan(ASN_SUBSCRIPTION_PLANS), false)
    assert.equal(
      asnCatalogIncludesShopPlan([
        ...ASN_SUBSCRIPTION_PLANS,
        { subject: 'advertisement', audience: 'shop' },
      ]),
      true,
    )
  })
})
