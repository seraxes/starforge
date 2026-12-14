/**
 * Core self-rescheduling job (`auth.verification-reminder`) — one activation
 * reminder per unverified account through the Email Manager trigger.
 * The first verification mail stays on the Better Auth Mailer path.
 * Flag off: no rows read, no emit, no timestamp.
 */

import 'server-only'

import { and, eq, isNull, lt } from 'drizzle-orm'

import { db, sfUsers } from '@/core/db'
import { getJobRunner, registerJobHandler } from '@/core/jobs'

import { authBaseURLConfig } from './base-url'
import { syncAuthEmailVerificationPolicy } from './email-verification-policy'
import { decideVerificationReminder } from './verification-reminder'

export const VERIFICATION_REMINDER_JOB = 'auth.verification-reminder' as const
export const VERIFICATION_REMINDER_MS = 60 * 60_000
/** Accounts younger than this still have the first verification mail fresh. */
export const VERIFICATION_REMINDER_MIN_AGE_MS = 24 * 60 * 60_000
const VERIFICATION_REMINDER_BATCH = 50

type ReminderGlobal = typeof globalThis & {
  __sfVerificationReminder?: boolean
}

type EmitEmailTrigger = (input: {
  triggerKey: string
  payload: Record<string, unknown>
}) => Promise<{ attempted: boolean }>

export type VerificationReminderRunResult = {
  flagOn: boolean
  scanned: number
  sent: number
}

async function loadEmitEmailTrigger(): Promise<EmitEmailTrigger | null> {
  const { loadModuleDoor } = await import('@/generated/module-registry.server')
  const door = await loadModuleDoor('email-manager-api-server')
  const emit = door?.emitEmailTrigger
  return typeof emit === 'function' ? (emit as EmitEmailTrigger) : null
}

export async function runVerificationReminder(
  now = new Date(),
): Promise<VerificationReminderRunResult> {
  const flagOn = await syncAuthEmailVerificationPolicy()
  if (!flagOn) return { flagOn, scanned: 0, sent: 0 }

  const rows = await db
    .select({
      id: sfUsers.id,
      name: sfUsers.name,
      email: sfUsers.email,
      emailVerified: sfUsers.emailVerified,
      reminderSentAt: sfUsers.verificationReminderSentAt,
    })
    .from(sfUsers)
    .where(
      and(
        eq(sfUsers.emailVerified, false),
        isNull(sfUsers.verificationReminderSentAt),
        isNull(sfUsers.hiddenAt),
        eq(sfUsers.banned, false),
        lt(sfUsers.createdAt, new Date(now.getTime() - VERIFICATION_REMINDER_MIN_AGE_MS)),
      ),
    )
    .limit(VERIFICATION_REMINDER_BATCH)
  if (!rows.length) return { flagOn, scanned: 0, sent: 0 }

  const emit = await loadEmitEmailTrigger()
  if (!emit) return { flagOn, scanned: rows.length, sent: 0 }

  const loginUrl = `${authBaseURLConfig().fallback.replace(/\/$/, '')}/login`
  let sent = 0
  for (const row of rows) {
    const decision = decideVerificationReminder({
      authRequireEmailVerification: flagOn,
      emailVerified: row.emailVerified,
      reminderSentAt: row.reminderSentAt,
    })
    if (decision.action !== 'send') continue
    try {
      const result = await emit({
        triggerKey: decision.triggerKey,
        payload: {
          userId: row.id,
          email: row.email,
          userName: row.name,
          loginUrl,
        },
      })
      // No rule bound or the pack is off: leave the row so a later rule still reaches it.
      if (!result.attempted) continue
      await db
        .update(sfUsers)
        .set({ verificationReminderSentAt: now })
        .where(and(eq(sfUsers.id, row.id), isNull(sfUsers.verificationReminderSentAt)))
      sent += 1
    } catch (error) {
      console.error('[auth] verification reminder emit failed', error)
    }
  }
  return { flagOn, scanned: rows.length, sent }
}

async function enqueueVerificationReminder(delayMs: number): Promise<boolean> {
  const runAt = Date.now() + Math.max(0, delayMs)
  try {
    const result = await getJobRunner().enqueue({
      name: VERIFICATION_REMINDER_JOB,
      runAt,
      idempotencyKey: `${VERIFICATION_REMINDER_JOB}:${Math.floor(runAt / VERIFICATION_REMINDER_MS)}`,
    })
    return result.ok
  } catch (error) {
    console.error('[auth] verification reminder schedule failed', error)
    return false
  }
}

/** Arm a self-rescheduling auth.verification-reminder. Safe to call more than once. */
export function ensureVerificationReminderJob(): void {
  registerJobHandler(VERIFICATION_REMINDER_JOB, async () => {
    try {
      await runVerificationReminder()
    } catch (error) {
      console.error('[auth] verification reminder run failed', error)
    } finally {
      await enqueueVerificationReminder(VERIFICATION_REMINDER_MS)
    }
  })

  const g = globalThis as ReminderGlobal
  if (g.__sfVerificationReminder) return
  g.__sfVerificationReminder = true
  void enqueueVerificationReminder(0).then((ok) => {
    if (!ok) g.__sfVerificationReminder = false
  })
}
