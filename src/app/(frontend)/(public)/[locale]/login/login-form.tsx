'use client'

import React, { useActionState, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'

import {
  loginAction,
  magicLinkAction,
  requestEmailOtpAction,
  verifyEmailOtpAction,
  type AuthActionState,
} from '@/core/auth/actions'
import { followDocumentNavigation } from '@/core/auth/follow-document-navigation'
import type { AuthPublicOptions } from '@/components/AuthOptionsLinks'
import { AuthCaptchaFields } from '@/core/security/captcha/AuthCaptchaFields'
import type { ResolvedCaptcha } from '@/core/security/captcha/types'

import {
  parseSocialLoginError,
  socialLoginErrorMessage,
  type SocialProviderId,
} from '@/core/auth/social-providers'

import { SocialSignInButtons } from './social-sign-in-buttons'
import { type LoginMode, parseLoginMode } from './login-mode'

export type { LoginMode }
export { parseLoginMode }

const initialState: AuthActionState = {}

async function passwordFormAction(
  prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const state = await loginAction(prev, formData)
  followDocumentNavigation(state.navigate)
  return state
}

async function otpFormAction(
  prev: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const intent = String(formData.get('intent') ?? 'request')
  const state =
    intent === 'verify'
      ? await verifyEmailOtpAction(prev, formData)
      : await requestEmailOtpAction(prev, formData)
  followDocumentNavigation(state.navigate)
  return state
}

const IDLE_CAPTCHA: ResolvedCaptcha = {
  required: false,
  provider: 'none',
  siteKey: null,
}

function resolveInitialMode(
  initial: LoginMode,
  magicLink: boolean,
  emailOtp: boolean,
): LoginMode {
  if (initial === 'magic' && !magicLink) return 'password'
  if (initial === 'otp' && !emailOtp) return 'password'
  return initial
}

export function LoginForm({
  next,
  resetSuccess,
  magicError,
  socialError,
  initialMode = 'password',
  showHelperLinks = true,
  captcha = IDLE_CAPTCHA,
  authOptions,
  socialProviders = [],
  socialErrorPath = '/login',
}: {
  next?: string
  resetSuccess?: boolean
  magicError?: boolean
  /** OAuth failure from `?error=google|apple|facebook|social`. */
  socialError?: string
  /** Deep-link from welcome/home CTAs (`?mode=magic|otp|password`). */
  initialMode?: LoginMode
  /** When false, omit forgot-password helpers (parent panel already lists them). */
  showHelperLinks?: boolean
  /** Auth-recovery captcha (magic link / email OTP request). */
  captcha?: ResolvedCaptcha
  /** Site Settings → Auth option gates (default all on). */
  authOptions?: AuthPublicOptions
  /** Server-only: configured social provider ids (never secrets). */
  socialProviders?: SocialProviderId[]
  /** Path used in OAuth `errorCallbackURL` (public or admin login). */
  socialErrorPath?: string
}) {
  const t = useTranslations('Auth')
  const socialErrorMessage = socialLoginErrorMessage(parseSocialLoginError(socialError))
  const magicLinkOn = authOptions?.magicLink !== false
  const emailOtpOn = authOptions?.emailOtp !== false
  const rememberMeOn = authOptions?.rememberMe !== false
  const forgotPasswordOn = authOptions?.forgotPassword !== false
  const forgotUsernameOn = authOptions?.forgotUsername !== false
  const requireEmailVerification = authOptions?.requireEmailVerification === true
  const showModeTabs = magicLinkOn || emailOtpOn

  const [mode, setMode] = useState<LoginMode>(() =>
    resolveInitialMode(initialMode, magicLinkOn, emailOtpOn),
  )
  const [passwordState, passwordAction, passwordPending] = useActionState(passwordFormAction, {
    ...initialState,
    next,
  })
  const [magicState, magicAction, magicPending] = useActionState(magicLinkAction, {
    ...initialState,
    next,
  })
  const [otpState, otpAction, otpPending] = useActionState(otpFormAction, {
    ...initialState,
    next,
  })

  const activeMode =
    mode === 'magic' && !magicLinkOn
      ? 'password'
      : mode === 'otp' && !emailOtpOn
        ? 'password'
        : mode

  return (
    <div className="auth-login">
      {resetSuccess ? (
        <p className="auth-success" role="status">
          {t('passwordUpdated')}
        </p>
      ) : null}
      {magicError ? (
        <p className="auth-error" role="alert">
          {t('magicLinkInvalid')}
        </p>
      ) : null}
      {socialErrorMessage ? (
        <p className="auth-error" role="alert">
          {socialErrorMessage}
        </p>
      ) : null}

      {socialProviders.length ? (
        <>
          <SocialSignInButtons
            providers={socialProviders}
            callbackURL={next || '/'}
            errorPath={socialErrorPath}
          />
          <p className="auth-divider" role="separator">
            {t('or')}
          </p>
        </>
      ) : null}

      {showModeTabs ? (
        <div className="auth-mode-tabs" role="tablist" aria-label={t('signInMethod')}>
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === 'password'}
            className={activeMode === 'password' ? 'auth-mode-tab is-active' : 'auth-mode-tab'}
            onClick={() => setMode('password')}
          >
            {t('password')}
          </button>
          {magicLinkOn ? (
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'magic'}
              className={activeMode === 'magic' ? 'auth-mode-tab is-active' : 'auth-mode-tab'}
              onClick={() => setMode('magic')}
            >
              {t('magicLink')}
            </button>
          ) : null}
          {emailOtpOn ? (
            <button
              type="button"
              role="tab"
              aria-selected={activeMode === 'otp'}
              className={activeMode === 'otp' ? 'auth-mode-tab is-active' : 'auth-mode-tab'}
              onClick={() => setMode('otp')}
            >
              {t('emailCode')}
            </button>
          ) : null}
        </div>
      ) : null}

      {activeMode === 'password' ? (
        <form className="auth-form" action={passwordAction} noValidate>
          {next || passwordState.next ? (
            <input type="hidden" name="next" value={passwordState.next ?? next} />
          ) : null}
          {requireEmailVerification ? (
            <p className="auth-hint">{t('verifyBeforeSignIn')}</p>
          ) : null}
          <label>
            {t('email')}
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              disabled={passwordPending}
              defaultValue={passwordState.email ?? ''}
              key={`pw-email-${passwordState.email ?? ''}-${passwordState.error ?? 'ok'}`}
            />
          </label>
          <label>
            {t('password')}
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              minLength={8}
              disabled={passwordPending}
            />
          </label>
          {rememberMeOn ? (
            <label className="auth-check">
              <input
                name="rememberMe"
                type="checkbox"
                value="true"
                defaultChecked
                disabled={passwordPending}
              />
              <span>{t('staySignedIn')}</span>
            </label>
          ) : null}
          {passwordState.error ? (
            <p className="auth-error" role="alert">
              {passwordState.error}
            </p>
          ) : null}
          <button type="submit" className="primary" disabled={passwordPending}>
            {passwordPending ? t('signingIn') : t('signIn')}
          </button>
          {showHelperLinks && (forgotPasswordOn || forgotUsernameOn) ? (
            <p className="auth-helpers">
              {forgotPasswordOn ? <Link href="/forgot-password">{t('forgotPassword')}</Link> : null}
              {forgotPasswordOn && forgotUsernameOn ? ' · ' : null}
              {forgotUsernameOn ? (
                <Link href="/forgot-username">Forgot login email?</Link>
              ) : null}
            </p>
          ) : null}
        </form>
      ) : null}

      {activeMode === 'magic' && magicLinkOn ? (
        <form className="auth-form" action={magicAction} noValidate>
          {next || magicState.next ? (
            <input type="hidden" name="next" value={magicState.next ?? next} />
          ) : null}
          <p className="auth-hint">{t('magicLinkHint')}</p>
          <label>
            {t('email')}
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              disabled={magicPending}
              defaultValue={magicState.email ?? ''}
              key={`magic-email-${magicState.email ?? ''}-${magicState.success ?? 'ok'}`}
            />
          </label>
          {magicState.error ? (
            <p className="auth-error" role="alert">
              {magicState.error}
            </p>
          ) : null}
          <AuthCaptchaFields captcha={captcha} />
          {magicState.success ? (
            <p className="auth-success" role="status">
              {magicState.success}
            </p>
          ) : null}
          <button type="submit" className="primary" disabled={magicPending}>
            {magicPending ? t('sending') : t('emailMagicLink')}
          </button>
        </form>
      ) : null}

      {activeMode === 'otp' && emailOtpOn ? (
        <form className="auth-form" action={otpAction} noValidate>
          {next || otpState.next ? (
            <input type="hidden" name="next" value={otpState.next ?? next} />
          ) : null}
          <input type="hidden" name="intent" value={otpState.otpSent ? 'verify' : 'request'} />
          <p className="auth-hint">{t('emailCodeHint')}</p>
          <label>
            {t('email')}
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              disabled={otpPending}
              defaultValue={otpState.email ?? ''}
              key={`otp-email-${otpState.email ?? ''}-${otpState.otpSent ? 'sent' : 'req'}`}
            />
          </label>
          {otpState.otpSent ? (
            <>
              <label>
                {t('oneTimeCode')}
                <input
                  name="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  disabled={otpPending}
                />
              </label>
              {rememberMeOn ? (
                <label className="auth-check">
                  <input
                    name="rememberMe"
                    type="checkbox"
                    value="true"
                    defaultChecked
                    disabled={otpPending}
                  />
                  <span>{t('staySignedIn')}</span>
                </label>
              ) : null}
            </>
          ) : null}
          {/* Required on request / resend; verify OTP ignores the token. */}
          <AuthCaptchaFields captcha={captcha} />
          {otpState.error ? (
            <p className="auth-error" role="alert">
              {otpState.error}
            </p>
          ) : null}
          {otpState.success ? (
            <p className="auth-success" role="status">
              {otpState.success}
            </p>
          ) : null}
          <button type="submit" className="primary" disabled={otpPending}>
            {otpPending
              ? otpState.otpSent
                ? t('verifying')
                : t('sending')
              : otpState.otpSent
                ? t('verifyCodeSignIn')
                : t('emailMeACode')}
          </button>
          {otpState.otpSent ? (
            <button
              type="submit"
              name="intent"
              value="request"
              className="secondary ghost"
              disabled={otpPending}
            >
              {t('sendNewCode')}
            </button>
          ) : null}
        </form>
      ) : null}
    </div>
  )
}
