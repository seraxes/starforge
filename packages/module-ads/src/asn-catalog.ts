/**
 * Airsoft Nexus 1.0 ads catalog. Inserted by scripts/asn-1-0-catalog.mts
 * on the ASN database. Not applied on every Starforge boot.
 */

export type AsnAdPackageSeed = {
  id: string
  title: string
  description: string
  price: number
  creditGrant: number
}

export type AsnAdPlacementSeed = {
  id: string
  label: string
  key: string
}

export const ASN_AD_PACKAGE: AsnAdPackageSeed = {
  id: 'asn-feed-package',
  title: 'Feed placement',
  description: 'One Social feed campaign on Airsoft Nexus.',
  price: 5000,
  creditGrant: 1,
}

export const ASN_AD_PLACEMENT: AsnAdPlacementSeed = {
  id: 'asn-social-feed',
  label: 'Social feed',
  key: 'social_feed',
}

export const ASN_SUBSCRIPTION_PLANS = [
  {
    id: 'asn-player-premium',
    subject: 'membership',
    audience: 'premium',
    title: 'Player premium',
  },
  {
    id: 'asn-player-premium-plus',
    subject: 'membership',
    audience: 'premium_plus',
    title: 'Player premium plus',
  },
  {
    id: 'asn-organizer',
    subject: 'organizer',
    audience: 'organizer',
    title: 'Organizer',
  },
  {
    id: 'asn-organizer-brand',
    subject: 'organizer',
    audience: 'brand',
    title: 'Brand organizer',
  },
  {
    id: 'asn-ad-organizer',
    subject: 'advertisement',
    audience: 'organizer',
    title: 'Organizer ads',
  },
  {
    id: 'asn-ad-marketplace',
    subject: 'advertisement',
    audience: 'marketplace',
    title: 'Marketplace ads',
  },
  {
    id: 'asn-ad-brand',
    subject: 'advertisement',
    audience: 'brand',
    title: 'Brand ads',
  },
] as const

export function asnCatalogIncludesShopPlan(
  plans: readonly { audience: string; subject: string }[],
): boolean {
  return plans.some((plan) => plan.subject === 'advertisement' && plan.audience === 'shop')
}
