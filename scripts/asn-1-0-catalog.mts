/**
 * Insert the Airsoft Nexus 1.0 subscription plans, ad package, and Social
 * feed placement when they are missing. Does not run on a normal install.
 *
 *   STARFORGE_ASN_CATALOG=1 npm exec tsx scripts/asn-1-0-catalog.mts
 */
import 'dotenv/config'

import { eq } from 'drizzle-orm'

import { db } from '@/core/db'
import {
  ASN_AD_PACKAGE,
  ASN_AD_PLACEMENT,
  ASN_SUBSCRIPTION_PLANS,
} from '@seraxes/module-ads/asn-catalog'
import { sfAdsPackages, sfAdsPlacements } from '@/modules/ads/schema'
import { sfSubPlans } from '@/modules/subscriptions/schema'

const PRICES: Record<string, number> = {
  'asn-player-premium': 1500,
  'asn-player-premium-plus': 3000,
  'asn-organizer': 5000,
  'asn-organizer-brand': 8000,
  'asn-ad-organizer': 2000,
  'asn-ad-marketplace': 2000,
  'asn-ad-brand': 2000,
}

async function main(): Promise<void> {
  if (process.env.STARFORGE_ASN_CATALOG !== '1') {
    console.error('Refused. Set STARFORGE_ASN_CATALOG=1 to insert the ASN 1.0 catalog.')
    process.exit(1)
  }

  for (const [index, plan] of ASN_SUBSCRIPTION_PLANS.entries()) {
    const [existing] = await db
      .select({ id: sfSubPlans.id })
      .from(sfSubPlans)
      .where(eq(sfSubPlans.id, plan.id))
      .limit(1)
    if (existing) continue
    await db.insert(sfSubPlans).values({
      id: plan.id,
      subject: plan.subject,
      audience: plan.audience,
      title: plan.title,
      description: plan.title,
      price: PRICES[plan.id] ?? 0,
      billingPeriod: 'month',
      billingIntervalCount: 1,
      active: true,
      sortOrder: index,
    })
    console.log(`inserted plan ${plan.id}`)
  }

  const [pkg] = await db
    .select({ id: sfAdsPackages.id })
    .from(sfAdsPackages)
    .where(eq(sfAdsPackages.id, ASN_AD_PACKAGE.id))
    .limit(1)
  if (!pkg) {
    await db.insert(sfAdsPackages).values({
      id: ASN_AD_PACKAGE.id,
      title: ASN_AD_PACKAGE.title,
      description: ASN_AD_PACKAGE.description,
      price: ASN_AD_PACKAGE.price,
      creditGrant: ASN_AD_PACKAGE.creditGrant,
      active: true,
      sortOrder: 0,
    })
    console.log(`inserted package ${ASN_AD_PACKAGE.id}`)
  }

  const [placement] = await db
    .select({ id: sfAdsPlacements.id })
    .from(sfAdsPlacements)
    .where(eq(sfAdsPlacements.id, ASN_AD_PLACEMENT.id))
    .limit(1)
  if (!placement) {
    await db.insert(sfAdsPlacements).values({
      id: ASN_AD_PLACEMENT.id,
      label: ASN_AD_PLACEMENT.label,
      key: ASN_AD_PLACEMENT.key,
      enabled: true,
    })
    console.log(`inserted placement ${ASN_AD_PLACEMENT.id}`)
  }

  console.log('ASN 1.0 catalog ensured.')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
