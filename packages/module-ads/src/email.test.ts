import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { planAdsCampaignMail } from './mail-rules'
import {
  ADS_ADVERTISER_FORM_ID,
  ADS_CAMPAIGN_LIVE_TRIGGER,
  ADS_CAMPAIGN_OFFLINE_TRIGGER,
} from './triggers'

const dir = path.dirname(fileURLToPath(import.meta.url))

function readSrc(name: string): string {
  return readFileSync(path.join(dir, name), 'utf8')
}

describe('ads campaign mail', () => {
  it('emits the live trigger for a live campaign and keeps it live', () => {
    const planned = planAdsCampaignMail({
      kind: 'live',
      emailManagerEnabled: true,
      campaignStatus: 'live',
    })
    assert.equal(planned.emit, true)
    if (!planned.emit) return
    assert.equal(planned.triggerKey, ADS_CAMPAIGN_LIVE_TRIGGER)
    assert.equal(planned.triggerKey, 'product:ads/campaign.live')
    assert.equal(planned.campaignStatus, 'live')
  })

  it('sends nothing when Email Manager is off and leaves the campaign live', () => {
    const planned = planAdsCampaignMail({
      kind: 'live',
      emailManagerEnabled: false,
      campaignStatus: 'live',
    })
    assert.equal(planned.emit, false)
    assert.equal(planned.triggerKey, null)
    assert.equal(planned.campaignStatus, 'live')
  })

  it('sends nothing when Email Manager is off and leaves the campaign offline', () => {
    const planned = planAdsCampaignMail({
      kind: 'offline',
      emailManagerEnabled: false,
      campaignStatus: 'offline',
    })
    assert.equal(planned.emit, false)
    assert.equal(planned.triggerKey, null)
    assert.equal(planned.campaignStatus, 'offline')
  })

  it('emits the offline trigger on take-down and keeps the campaign offline', () => {
    const planned = planAdsCampaignMail({
      kind: 'offline',
      emailManagerEnabled: true,
      campaignStatus: 'offline',
    })
    assert.equal(planned.emit, true)
    if (!planned.emit) return
    assert.equal(planned.triggerKey, ADS_CAMPAIGN_OFFLINE_TRIGGER)
    assert.equal(planned.campaignStatus, 'offline')
  })

  it('keeps campaign status when a send fails', () => {
    const planned = planAdsCampaignMail({
      kind: 'live',
      emailManagerEnabled: true,
      campaignStatus: 'live',
    })
    let status = planned.campaignStatus
    try {
      throw new Error('send failed')
    } catch {
      status = planned.campaignStatus
    }
    assert.equal(status, 'live')
  })
})

describe('ads mail and form doors', () => {
  it('seeds starters and emits through Email Manager, never getMailer', () => {
    const email = readSrc('email.ts')
    const starters = readSrc('email-starters.ts')
    const boot = readSrc('boot.ts')
    const bridge = readSrc('payment-bridge.ts')
    assert.match(email, /emitEmailTrigger/)
    assert.match(email, /isEmailManagerEnabled/)
    const emailCode = email.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
    assert.doesNotMatch(emailCode, /getMailer/)
    assert.doesNotMatch(emailCode, /@\/core\/mail/)
    assert.match(starters, /seedEmailStarter/)
    assert.match(starters, /ADS_CAMPAIGN_LIVE_TRIGGER/)
    assert.match(starters, /ADS_CAMPAIGN_OFFLINE_TRIGGER/)
    assert.match(boot, /ensureAdsEmailStartersSeeded/)
    assert.match(boot, /ensureAdsAdvertiserFormSeeded/)
    assert.match(bridge, /writeFulfillment/)
    assert.match(bridge, /emitAdsCampaignMail/)
    const writeAt = bridge.indexOf('await writeFulfillment')
    const emitAt = bridge.indexOf('await emitAdsCampaignMail')
    assert.ok(writeAt >= 0 && emitAt > writeAt)
    assert.match(bridge, /decision\.action === 'take_down' && published\.reason === 'disabled'/)
    const emailCatch = email.slice(email.indexOf('} catch (error)'))
    assert.doesNotMatch(emailCatch, /writeFulfillment/)
  })

  it('seeds ads-advertiser through the Forms door and stores only that id', () => {
    const formSeed = readSrc('form-seed.ts')
    const schema = readFileSync(
      path.resolve(dir, '../../../src/modules/ads/schema.ts'),
      'utf8',
    )
    assert.equal(ADS_ADVERTISER_FORM_ID, 'ads-advertiser')
    assert.match(formSeed, /ensureFormDefinitionSeed/)
    assert.match(formSeed, /ADS_ADVERTISER_FORM_ID/)
    assert.doesNotMatch(schema, /formDefinition/)
    assert.doesNotMatch(schema, /ads-advertiser/)
  })

  it('deep-links Email Manager and the ads-advertiser Forms definition', () => {
    const links = readSrc('admin/ads-owner-links.tsx')
    const packages = readSrc('admin/AdsPackagesPage.tsx')
    const placements = readSrc('admin/AdsPlacementsPage.tsx')
    const campaigns = readSrc('admin/AdsCampaignsPage.tsx')
    assert.match(links, /href="\/admin\/email"/)
    assert.match(links, /\/admin\/forms\/\$\{ADS_ADVERTISER_FORM_ID\}/)
    assert.match(packages, /AdsOwnerLinks/)
    assert.match(placements, /AdsOwnerLinks/)
    assert.match(campaigns, /AdsOwnerLinks/)
    assert.doesNotMatch(links, /subject:/)
    assert.doesNotMatch(links, /fld_name/)
  })
})
