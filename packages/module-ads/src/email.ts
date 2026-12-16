/**
 * product:ads → Email Manager. Never getMailer(). A send failure does not
 * roll back campaign status.
 */

import 'server-only'

import { eq } from 'drizzle-orm'

import { db, sfUsers } from '@/core/db'

import { ADS_CAMPAIGN_LIVE_TRIGGER, ADS_CAMPAIGN_OFFLINE_TRIGGER } from './triggers'

async function buyerEmail(userId: string): Promise<string> {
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

export async function emitAdsCampaignMail(input: {
  kind: 'live' | 'offline'
  buyerUserId: string
  campaignId: string
  title: string
  packageTitle: string
}): Promise<void> {
  try {
    const { emitEmailTrigger, isEmailManagerEnabled } = await import(
      '@/modules/email-manager/api.server'
    )
    if (!(await isEmailManagerEnabled())) return
    await emitEmailTrigger({
      triggerKey:
        input.kind === 'live' ? ADS_CAMPAIGN_LIVE_TRIGGER : ADS_CAMPAIGN_OFFLINE_TRIGGER,
      payload: {
        buyerEmail: await buyerEmail(input.buyerUserId),
        campaignId: input.campaignId,
        title: input.title,
        packageTitle: input.packageTitle,
      },
    })
  } catch (error) {
    console.error('[ads] email emit failed', input.kind, error)
  }
}
