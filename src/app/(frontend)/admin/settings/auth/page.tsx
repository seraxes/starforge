import React from 'react'
import Link from 'next/link'

import { isSocialProviderConfigured } from '@/core/auth/social-sign-in'
import {
  MODULE_IDS,
  getSiteSettings,
  isCatalogModuleEnabled,
} from '@/core/settings'
import { getSiteChrome } from '@/core/site-chrome'
import { AuthSettingsForm } from './auth-settings-form'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Settings — Auth & registration — Starforge',
  description: 'Registration enable and auth site policy.',
}

export default async function AdminSettingsAuthPage() {
  const [settings, chrome] = await Promise.all([getSiteSettings(), getSiteChrome()])
  const registrationEnabled = isCatalogModuleEnabled(settings, MODULE_IDS.registration)

  return (
    <section className="admin-section">
      <h2>Settings — Auth & registration</h2>
      <p className="lede admin-lede">
        Public registration and auth option policy. Forgot password, magic link, email OTP, 2FA,
        and social sign-in (Google / Apple / Facebook) use Better Auth. Social secrets live under{' '}
        <Link href="/admin/site-chrome/environment">Environment</Link>; Mailer under{' '}
        <Link href="/admin/site-chrome">Chrome</Link>. Registration also appears as{' '}
        <code>product:registration</code> under <Link href="/admin/settings">Modules</Link>.
      </p>
      <AuthSettingsForm
        registrationEnabled={registrationEnabled}
        authOptions={{
          forgotPasswordEnabled: chrome.authForgotPasswordEnabled,
          forgotUsernameEnabled: chrome.authForgotUsernameEnabled,
          magicLinkEnabled: chrome.authMagicLinkEnabled,
          emailOtpEnabled: chrome.authEmailOtpEnabled,
          rememberMeEnabled: chrome.authRememberMeEnabled,
          twoFactorEnabled: chrome.authTwoFactorEnabled,
          googleSignInEnabled: chrome.authGoogleSignInEnabled,
          appleSignInEnabled: chrome.authAppleSignInEnabled,
          facebookSignInEnabled: chrome.authFacebookSignInEnabled,
          requireEmailVerification: chrome.authRequireEmailVerification,
        }}
        socialConfigured={{
          google: isSocialProviderConfigured('google'),
          apple: isSocialProviderConfigured('apple'),
          facebook: isSocialProviderConfigured('facebook'),
        }}
        successUrls={{
          postLoginUrl: chrome.authPostLoginUrl,
          postRegisterUrl: chrome.authPostRegisterUrl,
          postLogoutUrl: chrome.authPostLogoutUrl,
        }}
      />
    </section>
  )
}
