import React from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { SiteLogo } from '@/components/SiteLogo'
import {
  buildConnectedSignInViews,
  listLinkableSocialProviders,
  listLinkedAccountsForUser,
} from '@/core/auth/linked-accounts'
import { getAppSession } from '@/core/auth/session'
import { listOfferedSocialProviders } from '@/core/auth/social-sign-in'
import { socialLinkErrorMessage } from '@/core/auth/social-providers'
import { getSiteSettings } from '@/core/settings'
import { getSiteChrome } from '@/core/site-chrome'
import { AccountSecurityPanel } from './account-security-panel'
import { ConnectedSignInSection } from './connected-sign-in'

export const metadata = {
  title: 'Account security — Starforge',
  description:
    'Manage connected sign-in, two-factor authentication, download your data, or delete your Starforge account.',
}

type Props = {
  searchParams: Promise<{ error?: string }>
}

export default async function AccountSecurityPage({ searchParams }: Props) {
  const query = await searchParams
  const [session, settings, chrome] = await Promise.all([
    getAppSession(),
    getSiteSettings(),
    getSiteChrome(),
  ])
  if (!session?.user) {
    redirect('/login?next=/account/security')
  }

  const user = session.user as { email: string; name: string; twoFactorEnabled?: boolean | null }
  const offered = listOfferedSocialProviders(chrome)
  const linked = await listLinkedAccountsForUser(session.user.id)
  const { rows, canUnlinkAny } = buildConnectedSignInViews(linked)
  const linkableProviders = listLinkableSocialProviders(offered, linked)
  const linkError = socialLinkErrorMessage(query.error)

  return (
    <div className="auth-page">
      <div className="auth-card auth-card--wide">
        <SiteLogo className="brand" href={null} fallbackName={settings.siteName} />
        <h1>Account security</h1>
        <p className="lede">
          Signed in as <strong>{user.email}</strong>
          {user.name ? <> ({user.name})</> : null}. Enable authenticator 2FA and keep recovery
          codes offline. You can also download your account data or delete your account below.
        </p>
        <ConnectedSignInSection
          rows={rows}
          canUnlinkAny={canUnlinkAny}
          linkableProviders={linkableProviders}
          linkError={linkError}
        />
        <AccountSecurityPanel twoFactorEnabled={Boolean(user.twoFactorEnabled)} />
        <p className="auth-switch">
          <Link href="/">Home</Link>
          {' · '}
          <Link href="/forgot-password">Change password via email</Link>
          {' · '}
          <Link href="/login?mode=magic">Magic link sign-in</Link>
          {' · '}
          <Link href="/login?mode=otp">Email code sign-in</Link>
        </p>
      </div>
    </div>
  )
}
