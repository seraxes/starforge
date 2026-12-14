import React from 'react'
import Link from 'next/link'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound, redirect } from 'next/navigation'

import { SiteLogo } from '@/components/SiteLogo'
import { getAppSession } from '@/core/auth/session'
import { isValidLocaleCode } from '@/core/i18n'
import { resolveCaptchaForSurface } from '@/core/security/captcha'
import { getSiteSettings } from '@/core/settings'
import { ForgotPasswordForm } from './forgot-password-form'

type Props = {
  params: Promise<{ locale: string }>
}

export async function generateMetadata({ params }: Props) {
  const { locale } = await params
  const t = await getTranslations({ locale, namespace: 'Auth' })
  return {
    title: t('forgotPasswordTitle'),
    description: t('forgotPasswordDescription'),
  }
}

export default async function ForgotPasswordPage({ params }: Props) {
  const { locale } = await params
  if (!isValidLocaleCode(locale)) {
    notFound()
  }
  setRequestLocale(locale)

  const [session, settings, t] = await Promise.all([
    getAppSession(),
    getSiteSettings(),
    getTranslations({ locale, namespace: 'Auth' }),
  ])
  if (session) {
    redirect('/account/security')
  }

  const captcha = await resolveCaptchaForSurface('auth-recovery')

  return (
    <div className="auth-page">
      <div className="auth-card">
        <SiteLogo className="brand" href={null} fallbackName={settings.siteName} />
        <h1>{t('forgotPasswordHeading')}</h1>
        <p className="lede">
          {t.rich('forgotPasswordLede', {
            strong: (chunks) => <strong>{chunks}</strong>,
          })}
        </p>
        <ForgotPasswordForm captcha={captcha} />
        <p className="auth-switch">
          <Link href="/login">{t('backToSignIn')}</Link>
          {' · '}
          <Link href="/forgot-username">Forgot login email?</Link>
        </p>
      </div>
    </div>
  )
}
