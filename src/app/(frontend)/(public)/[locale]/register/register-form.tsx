'use client'

import React, { useActionState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'

import { registerAction, type AuthActionState } from '@/core/auth/actions'
import { AuthCaptchaFields } from '@/core/security/captcha/AuthCaptchaFields'
import type { ResolvedCaptcha } from '@/core/security/captcha/types'

const initialState: AuthActionState = {}

export function RegisterForm({
  captcha,
  requireEmailVerification = false,
  privacyUrl = '',
}: {
  captcha: ResolvedCaptcha
  requireEmailVerification?: boolean
  privacyUrl?: string
}) {
  const t = useTranslations('Auth')
  const [state, formAction, pending] = useActionState(registerAction, initialState)
  const privacyHref = privacyUrl.trim()

  if (state.success) {
    return (
      <div className="auth-form">
        <p className="auth-success" role="status">
          {state.success}
        </p>
        <p className="auth-helpers">
          <Link href="/login">{t('backToSignIn')}</Link>
        </p>
      </div>
    )
  }

  return (
    <form className="auth-form" action={formAction} noValidate>
      <label>
        {t('name')}
        <input
          name="name"
          type="text"
          autoComplete="name"
          required
          disabled={pending}
          defaultValue={state.name ?? ''}
          key={`name-${state.name ?? ''}-${state.error ?? 'ok'}`}
        />
      </label>
      <label>
        {t('email')}
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          disabled={pending}
          defaultValue={state.email ?? ''}
          key={`email-${state.email ?? ''}-${state.error ?? 'ok'}`}
        />
      </label>
      <p className="auth-hint">
        {requireEmailVerification ? t('registerEmailHintVerify') : t('registerEmailHint')}
      </p>
      <label>
        {t('password')}
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          disabled={pending}
        />
      </label>
      <p className="auth-hint">{t('passwordMinHint')}</p>
      <label>
        {t('confirmPassword')}
        <input
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          disabled={pending}
        />
      </label>
      {privacyHref ? (
        <label className="auth-check">
          <input name="acceptTerms" type="checkbox" value="true" required disabled={pending} />
          <span>
            {t.rich('acceptPrivacy', {
              policy: (chunks) => (
                <a href={privacyHref} target="_blank" rel="noopener noreferrer">
                  {chunks}
                </a>
              ),
            })}
          </span>
        </label>
      ) : null}
      <AuthCaptchaFields captcha={captcha} />
      {state.error ? (
        <p className="auth-error" role="alert">
          {state.error}
        </p>
      ) : null}
      <button type="submit" className="primary" disabled={pending}>
        {pending ? t('creatingAccount') : t('createAccount')}
      </button>
      <p className="auth-helpers">
        <Link href="/login">{t('alreadyHaveAccount')}</Link>
        {' · '}
        <Link href="/forgot-password">{t('forgotPassword')}</Link>
      </p>
    </form>
  )
}
