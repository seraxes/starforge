/**
 * product:ads process boot. Idempotent. Returns immediately when Ads is off.
 */

import { isCatalogBootEnabled } from '@/core/modules/module-boot'

export async function bootAds(options?: {
  isEnabled?: () => Promise<boolean>
}): Promise<void> {
  try {
    const enabled = options?.isEnabled
      ? await options.isEnabled()
      : await (async () => {
          const { MODULE_IDS } = await import('@/core/settings')
          return isCatalogBootEnabled(MODULE_IDS.ads)
        })()
    if (!enabled) return

    const { ensureAdsPaymentHook, ensureAdsPaymentHookReady } = await import('./payment-bridge')
    const { ensureAdsEmailStartersSeeded } = await import('./email-starters')
    const { ensureAdsAdvertiserFormSeeded } = await import('./form-seed')
    ensureAdsPaymentHook()
    await ensureAdsPaymentHookReady()
    await ensureAdsEmailStartersSeeded()
    await ensureAdsAdvertiserFormSeeded()
  } catch (error) {
    console.error('[ads] boot failed', error)
  }
}
