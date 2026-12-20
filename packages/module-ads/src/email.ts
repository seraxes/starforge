/**
 * product:ads → Email Manager. Never getMailer(). A send failure does not
 * roll back campaign status.
 */

import 'server-only'

import { eq } from 'drizzle-orm'

import { db, sfUsers } from '@/core/db'

import { planAdsCampaignMail } from './mail-rules'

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
    const planned = planAdsCampaignMail({
      kind: input.kind,
      emailManagerEnabled: await isEmailManagerEnabled(),
      campaignStatus: input.kind === 'live' ? 'live' : 'offline',
    })
    if (!planned.emit) return
    await emitEmailTrigger({
      triggerKey: planned.triggerKey,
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
