import React from 'react'
import Link from 'next/link'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound, redirect } from 'next/navigation'

import { SiteLogo } from '@/components/SiteLogo'
import { getAppSession } from '@/core/auth/session'
import { resolvePostRegisterUrl } from '@/core/auth/success-urls'
import { isValidLocaleCode } from '@/core/i18n'
import { resolveCaptchaForSurface } from '@/core/security/captcha'
import { getSiteSettings } from '@/core/settings'
import { getSiteChrome } from '@/core/site-chrome'
import { RegisterForm } from './register-form'

type Props = {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: Props) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Auth' })
  return {
    title: t('registerTitle'),
    description: t('registerDescription'),
  }
}

export default async function RegisterPage({ params }: Props) {
  const { locale } = await params
  if (!isValidLocaleCode(locale)) {
    notFound()
  }
  setRequestLocale(locale)

  const [session, settings, chrome, t] = await Promise.all([
    getAppSession(),
    getSiteSettings(),
    getSiteChrome(),
    getTranslations({ locale, namespace: 'Auth' }),
  ])
  if (session) {
    redirect(await resolvePostRegisterUrl())
  }

  if (!settings.features.registration) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <SiteLogo className="brand" href={null} fallbackName={settings.siteName} />
          <h1>{t('registrationClosed')}</h1>
          <p className="lede">
            {t.rich('registrationClosedLede', {
              signIn: (chunks) => <Link href="/login">{chunks}</Link>,
              settings: (chunks) => <Link href="/admin/settings/auth">{chunks}</Link>,
            })}
          </p>
          <p className="auth-switch">
            <Link href="/">{t('backToHome')}</Link>
          </p>
        </div>
      </div>
    )
  }

  const captcha = await resolveCaptchaForSurface('register')
  const requireEmailVerification = chrome.authRequireEmailVerification

  return (
    <div className="auth-page">
      <div className="auth-card">
        <SiteLogo className="brand" href={null} fallbackName={settings.siteName} />
        <h1>{t('registerHeading')}</h1>
        <p className="lede">
          {t.rich('registerLede', {
            strong: (chunks) => <strong>{chunks}</strong>,
          })}
          {requireEmailVerification ? <> {t('registerVerifyHint')}</> : null}{' '}
          {t.rich('registerAfterSignIn', {
            security: (chunks) => <Link href="/account/security">{chunks}</Link>,
            cms: (chunks) => <Link href="/cms/admin">{chunks}</Link>,
          })}
        </p>
        <RegisterForm
          captcha={captcha}
          requireEmailVerification={requireEmailVerification}
          privacyUrl={chrome.consentPrivacyUrl}
        />
        <p className="auth-switch">
          {t('alreadyHaveAccount')} <Link href="/login">{t('signIn')}</Link>
          {' · '}
          <Link href="/forgot-password">{t('forgotPassword')}</Link>
          {' · '}
          <Link href="/forgot-username">Forgot login email?</Link>
          {' · '}
          <Link href="/login?mode=magic">{t('magicLink')}</Link>
          {' · '}
          <Link href="/account/security">2FA after sign-in</Link>
        </p>
      </div>
    </div>
  )
}
