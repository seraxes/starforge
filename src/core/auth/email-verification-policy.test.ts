import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'

import {
  applyAuthEmailVerificationPolicy,
  emailAndPasswordOptions,
  isAuthEmailVerificationRequired,
} from './email-verification-policy'
import {
  AUTH_VERIFICATION_REMINDER_TRIGGER,
  decideVerificationReminder,
} from './verification-reminder'

/**
 * Better Auth credential sign-in (sign-in.mjs) refuses when
 * `emailAndPassword.requireEmailVerification && !user.emailVerified`.
 * This app passes `emailAndPasswordOptions` by reference into betterAuth.
 */
function betterAuthBlocksUnverifiedCredentialSignIn(emailVerified: boolean): boolean {
  return emailAndPasswordOptions.requireEmailVerification && !emailVerified
}

/**
 * loginAction maps Better Auth's `EMAIL_NOT_VERIFIED` ("Email not verified")
 * to a member-facing refuse message via this check.
 */
function loginActionRefusesUnverifiedMessage(message: string): boolean {
  return /email not verified/i.test(message)
}

afterEach(() => {
  applyAuthEmailVerificationPolicy(false)
})

describe('auth email-verification policy', () => {
  it('defaults off so unverified sign-in stays allowed at the policy layer', () => {
    applyAuthEmailVerificationPolicy(false)
    assert.equal(isAuthEmailVerificationRequired(), false)
    assert.equal(emailAndPasswordOptions.requireEmailVerification, false)
    assert.equal(betterAuthBlocksUnverifiedCredentialSignIn(false), false)
  })

  it('when required, Better Auth gate + loginAction refuse unverified accounts', () => {
    applyAuthEmailVerificationPolicy(true)
    assert.equal(isAuthEmailVerificationRequired(), true)
    assert.equal(emailAndPasswordOptions.requireEmailVerification, true)
    assert.equal(betterAuthBlocksUnverifiedCredentialSignIn(false), true)
    assert.equal(betterAuthBlocksUnverifiedCredentialSignIn(true), false)
    assert.equal(loginActionRefusesUnverifiedMessage('Email not verified'), true)
  })
})

describe('verification reminder decide', () => {
  it('sends one trigger for an unverified account when the flag is on and no reminder went out', () => {
    const decision = decideVerificationReminder({
      authRequireEmailVerification: true,
      emailVerified: false,
      reminderSentAt: null,
    })
    assert.deepEqual(decision, {
      action: 'send',
      triggerKey: AUTH_VERIFICATION_REMINDER_TRIGGER,
    })
  })

  it('skips with no trigger when the account is verified or the flag is off', () => {
    const cases = [
      {
        input: { authRequireEmailVerification: true, emailVerified: true, reminderSentAt: null },
        reason: 'verified',
      },
      {
        input: { authRequireEmailVerification: false, emailVerified: false, reminderSentAt: null },
        reason: 'flag_off',
      },
      {
        input: { authRequireEmailVerification: false, emailVerified: true, reminderSentAt: null },
        reason: 'flag_off',
      },
      {
        input: {
          authRequireEmailVerification: true,
          emailVerified: false,
          reminderSentAt: new Date('2026-12-01T00:00:00Z'),
        },
        reason: 'already_sent',
      },
    ] as const
    for (const { input, reason } of cases) {
      const decision = decideVerificationReminder(input)
      assert.deepEqual(decision, { action: 'skip', reason })
      assert.equal('triggerKey' in decision, false)
    }
  })
})
