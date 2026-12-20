/**
 * product:chat unbound draft sweep (`chat.draftSweep`).
 *
 * Deletes member uploads tagged `chat-draft` that are older than 24 hours
 * and not bound on `sf_chat_attachments`. Each delete holds the media bind
 * advisory lock that send also takes, and re-checks the binding inside it.
 * Boot arms the job only when Chat is enabled.
 */

import 'server-only'

import { getJobRunner, registerJobHandler } from '@/core/jobs'

import { CHAT_DRAFT_CONTEXT, CHAT_DRAFT_MAX_AGE_MS } from './rules'
import { sweepChatDrafts } from './store'

export const CHAT_DRAFT_SWEEP_JOB = 'chat.draftSweep' as const
export const CHAT_DRAFT_SWEEP_MS = 60 * 60 * 1000

type SweepGlobal = typeof globalThis & {
  __sfChatDraftSweep?: boolean
}

export async function runChatDraftSweep(now = new Date()): Promise<{
  deleted: number
}> {
  const media = await import('@/modules/media/api.server')
  const olderThan = new Date(now.getTime() - CHAT_DRAFT_MAX_AGE_MS)
  const drafts = await media.listMemberMediaOwnersByContext(
    CHAT_DRAFT_CONTEXT,
    olderThan,
  )
  return sweepChatDrafts({
    drafts,
    now,
    removeMedia: (mediaId) => media.removeMediaAsset(mediaId),
  })
}

async function enqueueChatDraftSweep(delayMs: number): Promise<boolean> {
  const runAt = Date.now() + Math.max(0, delayMs)
  try {
    const result = await getJobRunner().enqueue({
      name: CHAT_DRAFT_SWEEP_JOB,
      runAt,
      idempotencyKey: `${CHAT_DRAFT_SWEEP_JOB}:${Math.floor(runAt / CHAT_DRAFT_SWEEP_MS)}`,
    })
    return result.ok
  } catch (error) {
    console.error('[chat] draft sweep schedule failed', error)
    return false
  }
}

/**
 * Arm a self-rescheduling chat.draftSweep. Safe to call more than once.
 * Caller must only arm when Chat is enabled.
 */
export function ensureChatDraftSweep(): void {
  registerJobHandler(CHAT_DRAFT_SWEEP_JOB, async () => {
    try {
      await runChatDraftSweep()
    } finally {
      await enqueueChatDraftSweep(CHAT_DRAFT_SWEEP_MS)
    }
  })

  const g = globalThis as SweepGlobal
  if (g.__sfChatDraftSweep) return
  g.__sfChatDraftSweep = true
  void enqueueChatDraftSweep(0).then((ok) => {
    if (!ok) g.__sfChatDraftSweep = false
  })
}
