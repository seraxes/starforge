/**
 * Host shim. Core Update keeps the pinned Ads package. Ads 0.1.0 has no boot.
 * A later pack exports `bootAds` from the package root; this loader calls it
 * when that export is present.
 */

type AdsPackageBoot = {
  bootAds?: (options?: { isEnabled?: () => Promise<boolean> }) => Promise<void>
}

export async function bootAds(options?: {
  isEnabled?: () => Promise<boolean>
}): Promise<void> {
  try {
    const mod = (await import('@seraxes/module-ads')) as AdsPackageBoot
    if (typeof mod.bootAds !== 'function') return
    await mod.bootAds(options)
  } catch (error) {
    console.error('[ads] boot failed', error)
  }
}
