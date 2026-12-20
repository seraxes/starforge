/**
 * Ads ↔ Payments and Social.
 * Quote is server-side. The hook grants credits and publishes only when the
 * buyer has an advertisement period and Social is on. Refund or expire takes
 * a live campaign down. A pending campaign stays put. A second expire or
 * refund is a no-op.
 */

import 'server-only'

import { eq } from 'drizzle-orm'
import { getLocale } from 'next-intl/server'

import { db, sfUsers } from '@/core/db'
import { DEFAULT_LOCALE, isAppLocale, type AppLocale } from '@/core/i18n/locales'
import { withLocalePrefix } from '@/core/i18n/path'
import { majorToMinor } from '@/core/payments'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { sfAdsCampaigns, sfAdsCredits } from '@/modules/ads/schema'

import { emitAdsCampaignMail } from './email'
import {
  ADS_ACTIVITY_KIND,
  ADS_PAYMENT_HOOK,
  ADS_SOURCE_MODULE,
  ADS_SOURCE_TYPE,
  buyerMayAdvertise,
  decideAdsPayment,
  nextCreditBalance,
  quoteAdsPackage,
  type AdsHookStatus,
} from './fulfillment'
import { findCampaignById, findCreditBalanceByBuyer, findPackageById } from './store'

export { ADS_PAYMENT_HOOK }

let hookReady: Promise<void> | null = null

async function loadBuyerEmail(userId: string): Promise<string> {
  const id = userId.trim()
  if (!id) return ''
  try {
    const rows = await db
      .select({ email: sfUsers.email })
      .from(sfUsers)
      .where(eq(sfUsers.id, id))
      .limit(1)
    return String(rows[0]?.email ?? '')
      .trim()
      .toLowerCase()
  } catch {
    return ''
  }
}

async function writeFulfillment(input: {
  campaignId: string
  buyerUserId: string
  status: 'live' | 'offline'
  socialPostId: string | null
  balance: number
}): Promise<void> {
  const now = new Date()
  await db.transaction(async (tx) => {
    await tx
      .update(sfAdsCampaigns)
      .set({
        status: input.status,
        socialPostId: input.socialPostId,
        updatedAt: now,
      })
      .where(eq(sfAdsCampaigns.id, input.campaignId))

    const [existing] = await tx
      .select({ id: sfAdsCredits.id })
      .from(sfAdsCredits)
      .where(eq(sfAdsCredits.buyerUserId, input.buyerUserId))
      .limit(1)
    if (existing) {
      await tx
        .update(sfAdsCredits)
        .set({ balance: input.balance, updatedAt: now })
        .where(eq(sfAdsCredits.id, existing.id))
      return
    }
    await tx.insert(sfAdsCredits).values({
      id: `acred_${input.buyerUserId}`,
      buyerUserId: input.buyerUserId,
      balance: input.balance,
      createdAt: now,
      updatedAt: now,
    })
  })
}

export async function applyAdsPackagePaymentResult(
  orderId: string,
  status: AdsHookStatus,
  lines: Array<{
    sourceModule: string
    sourceType: string
    sourceId: string
  }>,
): Promise<void> {
  if (!orderId.trim()) return
  for (const line of lines) {
    if (line.sourceModule !== ADS_SOURCE_MODULE || line.sourceType !== ADS_SOURCE_TYPE) continue
    const campaignId = String(line.sourceId ?? '').trim()
    if (!campaignId) continue
    try {
      await applyOneCampaign(campaignId, status)
    } catch (error) {
      console.error('[ads] fulfillment failed', campaignId, error)
    }
  }
}

async function applyOneCampaign(campaignId: string, status: AdsHookStatus): Promise<void> {
  const campaign = await findCampaignById(campaignId)
  if (!campaign) return
  const pkg = await findPackageById(campaign.packageId)
  if (!pkg) return

  const subscriptions = await import('@/modules/subscriptions/api')
  const audience = await subscriptions.resolveAudience(campaign.buyerUserId)
  const periods = await subscriptions.listActivePeriodsForUser(campaign.buyerUserId)
  const entitled = buyerMayAdvertise(periods, audience.periodIds)

  let socialEnabled = false
  try {
    const settings = await getSiteSettings()
    socialEnabled = isCatalogModuleEnabled(settings, MODULE_IDS.social)
  } catch {
    socialEnabled = false
  }

  const decision = decideAdsPayment({
    hookStatus: status,
    entitled,
    socialEnabled,
    campaignStatus: campaign.status,
    creditGrant: pkg.creditGrant,
  })
  if (decision.action === 'refuse' || decision.action === 'leave') return

  const { publishActivity } = await import('@/modules/social/api.server')
  const published = await publishActivity({
    sourceModule: ADS_SOURCE_MODULE,
    sourceId: campaign.id,
    activityKind: ADS_ACTIVITY_KIND,
    actorUserId: campaign.buyerUserId,
    audience: 'public',
    visible: decision.visible,
    snapshot: {
      title: campaign.copyTitle || pkg.title,
      mediaId: campaign.creativeMediaId || undefined,
    },
  })
  let socialPostId = campaign.socialPostId
  if (published.ok) {
    socialPostId = published.post.id
  } else if (!(decision.action === 'take_down' && published.reason === 'disabled')) {
    return
  }

  const balanceRow = await findCreditBalanceByBuyer(campaign.buyerUserId)
  const balance = nextCreditBalance(balanceRow?.balance ?? 0, decision.creditDelta)
  await writeFulfillment({
    campaignId: campaign.id,
    buyerUserId: campaign.buyerUserId,
    status: decision.action === 'go_live' ? 'live' : 'offline',
    socialPostId,
    balance,
  })
  await emitAdsCampaignMail({
    kind: decision.action === 'go_live' ? 'live' : 'offline',
    buyerUserId: campaign.buyerUserId,
    campaignId: campaign.id,
    title: campaign.copyTitle || pkg.title,
    packageTitle: pkg.title,
  })
}

export function ensureAdsPaymentHookReady(): Promise<void> {
  if (!hookReady) {
    hookReady = import('@/modules/payments/api')
      .then(({ registerPaymentConsumerHook }) => {
        registerPaymentConsumerHook(ADS_PAYMENT_HOOK, async (ctx) => {
          await applyAdsPackagePaymentResult(ctx.orderId, ctx.status, ctx.lines)
        })
      })
      .catch((error) => {
        console.error('[ads] payment hook register failed', error)
        hookReady = null
      })
  }
  return hookReady ?? Promise.resolve()
}

export function ensureAdsPaymentHook(): void {
  void ensureAdsPaymentHookReady()
}

export type StartAdsCheckoutInput = {
  campaignId: string
  buyerUserId: string
  buyerEmail?: string | null
  method?: string
  couponCode?: string | null
}

export type StartAdsCheckoutResult =
  | { ok: true; orderId: string; redirectPath: string }
  | { ok: false; error: string }

export async function startAdsPackageCheckout(
  input: StartAdsCheckoutInput,
): Promise<StartAdsCheckoutResult> {
  const campaignId = String(input.campaignId ?? '').trim()
  const buyerUserId = String(input.buyerUserId ?? '').trim()
  if (!campaignId || !buyerUserId) {
    return { ok: false, error: 'Campaign and buyer are required.' }
  }

  const site = await getSiteSettings()
  if (!isCatalogModuleEnabled(site, MODULE_IDS.ads)) {
    return { ok: false, error: 'Ads is disabled.' }
  }

  const campaign = await findCampaignById(campaignId)
  if (!campaign) return { ok: false, error: 'Campaign not found.' }
  if (campaign.buyerUserId !== buyerUserId) {
    return { ok: false, error: 'Only the buyer may pay for this campaign.' }
  }
  if (campaign.status === 'live') return { ok: false, error: 'Campaign is already live.' }

  const pkg = await findPackageById(campaign.packageId)
  const quote = quoteAdsPackage(pkg)
  if (!quote.ok) return { ok: false, error: 'Package is not for sale.' }

  const subscriptions = await import('@/modules/subscriptions/api')
  const audience = await subscriptions.resolveAudience(buyerUserId)
  const periods = await subscriptions.listActivePeriodsForUser(buyerUserId)
  if (!buyerMayAdvertise(periods, audience.periodIds)) {
    return { ok: false, error: 'An advertisement subscription is required.' }
  }

  const email =
    String(input.buyerEmail ?? '').trim().toLowerCase() || (await loadBuyerEmail(buyerUserId))
  if (!email) return { ok: false, error: 'Buyer email is required for checkout.' }

  ensureAdsPaymentHook()
  const payments = await import('@/modules/payments/api')
  const paySettings = await payments.getPaymentsSettings()
  const currency = paySettings.currency || 'HUF'
  const unitAmountMinor = majorToMinor(quote.priceMajor, currency)
  if (unitAmountMinor == null || unitAmountMinor <= 0) {
    return { ok: false, error: 'Package price is not payable.' }
  }

  const method =
    input.method && paySettings.enabledMethods.includes(input.method)
      ? input.method
      : paySettings.enabledMethods[0] || 'bank_transfer'

  let locale: AppLocale = DEFAULT_LOCALE
  try {
    const loc = await getLocale()
    if (isAppLocale(loc)) locale = loc
  } catch {
    /* default */
  }

  const cartId = await payments.createCart({ userId: buyerUserId })
  const line = await payments.addCartLine(cartId, {
    sourceModule: ADS_SOURCE_MODULE,
    sourceType: ADS_SOURCE_TYPE,
    sourceId: campaignId,
    title: `Ad package — ${pkg?.title ?? 'Campaign'}`.slice(0, 500),
    qty: 1,
    unitAmountMinor,
    metadata: { campaignId, buyerUserId },
  })
  if (!line.ok) return { ok: false, error: line.error }

  const started = await payments.startCheckout({
    cartId,
    method: method as never,
    buyer: { email, userId: buyerUserId },
    idempotencyKey: `ads_package_${campaignId}`,
    returnUrl: withLocalePrefix('/admin/ads/campaigns', locale),
    cancelUrl: withLocalePrefix('/admin/ads/campaigns', locale),
    consumerHook: ADS_PAYMENT_HOOK,
    couponCode: input.couponCode || undefined,
    metadata: { campaignId, buyerUserId, buyerEmail: email },
  })
  if (!started.ok) return { ok: false, error: started.error }

  return {
    ok: true,
    orderId: started.orderId,
    redirectPath: withLocalePrefix(`/checkout/${started.orderId}`, locale),
  }
}
