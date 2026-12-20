/**
 * Ads paid / expire / refund decisions. Pure. The payment bridge applies them.
 * Payments owns the charge. This file decides credits, campaign status, and
 * whether the Social card is visible.
 */

export const ADS_PAYMENT_HOOK = 'ads.packagePaid' as const
export const ADS_SOURCE_MODULE = 'product:ads' as const
export const ADS_SOURCE_TYPE = 'campaign_credit' as const
export const ADS_ACTIVITY_KIND = 'campaign.live' as const

export const ADS_ADVERTISEMENT_AUDIENCES = ['organizer', 'marketplace', 'brand'] as const

export type AdsHookStatus = 'paid' | 'expired' | 'failed' | 'refunded'

export type AdsCampaignPhase = 'draft' | 'pending' | 'live' | 'offline'

export type AdvertisementPeriod = {
  id: string
  status: string
  subject: string
  audience: string
}

export function periodAllowsAdvertisement(period: AdvertisementPeriod): boolean {
  if (period.status !== 'active') return false
  if (period.subject.trim() !== 'advertisement') return false
  const audience = period.audience.trim()
  return (ADS_ADVERTISEMENT_AUDIENCES as readonly string[]).includes(audience)
}

/** Active advertisement period whose id resolveAudience already returned. Shop is refused. */
export function buyerMayAdvertise(
  periods: readonly AdvertisementPeriod[],
  activePeriodIds: readonly string[],
): boolean {
  const allowed = new Set(activePeriodIds.map((id) => id.trim()).filter(Boolean))
  if (allowed.size === 0) return false
  return periods.some(
    (period) => allowed.has(period.id) && periodAllowsAdvertisement(period),
  )
}

export function quoteAdsPackage(pkg: {
  price: number
  active: boolean
} | null): { ok: true; priceMajor: number } | { ok: false; reason: 'missing' | 'inactive' | 'unpriced' } {
  if (!pkg) return { ok: false, reason: 'missing' }
  if (!pkg.active) return { ok: false, reason: 'inactive' }
  if (!Number.isFinite(pkg.price) || pkg.price < 1) return { ok: false, reason: 'unpriced' }
  return { ok: true, priceMajor: Math.floor(pkg.price) }
}

export function nextCreditBalance(balance: number, delta: number): number {
  const base = Number.isFinite(balance) ? Math.floor(balance) : 0
  const change = Number.isFinite(delta) ? Math.floor(delta) : 0
  const next = base + change
  return next < 0 ? 0 : next
}

export type AdsPaymentDecision =
  | { action: 'refuse'; reason: 'not_entitled' | 'social_off' }
  | { action: 'go_live'; creditDelta: number; visible: true }
  | { action: 'take_down'; creditDelta: number; visible: false }
  | { action: 'leave' }

export function decideAdsPayment(input: {
  hookStatus: AdsHookStatus
  entitled: boolean
  socialEnabled: boolean
  campaignStatus: AdsCampaignPhase
  creditGrant: number
}): AdsPaymentDecision {
  const grant = Number.isFinite(input.creditGrant) ? Math.max(0, Math.floor(input.creditGrant)) : 0

  if (input.hookStatus === 'paid') {
    if (!input.entitled) return { action: 'refuse', reason: 'not_entitled' }
    if (!input.socialEnabled) return { action: 'refuse', reason: 'social_off' }
    if (input.campaignStatus === 'live') return { action: 'leave' }
    return { action: 'go_live', creditDelta: grant, visible: true }
  }

  if (input.hookStatus === 'refunded' || input.hookStatus === 'expired') {
    if (input.campaignStatus !== 'live') return { action: 'leave' }
    return { action: 'take_down', creditDelta: -grant, visible: false }
  }

  return { action: 'leave' }
}
