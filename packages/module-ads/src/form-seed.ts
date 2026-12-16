/**
 * Advertiser intake lives in Forms. Ads only seeds the definition id and
 * deep-links to /admin/forms/ads-advertiser.
 */

import 'server-only'

import { ADS_ADVERTISER_FORM_ID } from './triggers'

export async function ensureAdsAdvertiserFormSeeded(): Promise<void> {
  try {
    const { emptyFormDefinitionDocument } = await import('@/modules/forms/api')
    const { ensureFormDefinitionSeed } = await import('@/modules/forms/api.server')
    const document = emptyFormDefinitionDocument('contact')
    document.title = 'Advertiser application'
    document.description = 'Apply to buy an Airsoft Nexus ad package.'
    await ensureFormDefinitionSeed({
      id: ADS_ADVERTISER_FORM_ID,
      label: 'Advertiser application',
      document,
    })
  } catch (error) {
    console.error('[ads] advertiser form seed failed', error)
  }
}
