/**
 * One-time activation reminder for unverified accounts (social must-have A2).
 * Pure decide; the job in `verification-reminder-job.ts` loads rows, emits the
 * Email Manager trigger, then stamps `verificationReminderSentAt`.
 */

export const AUTH_VERIFICATION_REMINDER_TRIGGER = 'platform:auth/verification-reminder' as const

export type VerificationReminderInput = {
  authRequireEmailVerification: boolean
  emailVerified: boolean
  reminderSentAt: Date | null
}

export type VerificationReminderDecision =
  | { action: 'send'; triggerKey: typeof AUTH_VERIFICATION_REMINDER_TRIGGER }
  | { action: 'skip'; reason: 'flag_off' | 'verified' | 'already_sent' }

export function decideVerificationReminder(
  input: VerificationReminderInput,
): VerificationReminderDecision {
  if (input.authRequireEmailVerification !== true) {
    return { action: 'skip', reason: 'flag_off' }
  }
  if (input.emailVerified !== false) {
    return { action: 'skip', reason: 'verified' }
  }
  if (input.reminderSentAt !== null) {
    return { action: 'skip', reason: 'already_sent' }
  }
  return { action: 'send', triggerKey: AUTH_VERIFICATION_REMINDER_TRIGGER }
}
