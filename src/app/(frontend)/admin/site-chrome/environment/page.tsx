import React from 'react'
import Link from 'next/link'

import { requireDeveloperAdmin, userIsDeveloperAdmin } from '@/core/auth/admin'
import { getAdminSession } from '@/core/auth/admin-session'
import { loadEnvEditorSnapshot, readEnvEditorGate } from '@/core/env-editor/server'

import { EnvironmentEditorForm } from './environment-editor-form'
import { EnvironmentGateForm } from './environment-gate-form'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Environment — Starforge',
  description:
    'Gated editor for gitignored .env.local overlay — secrets never stored in Postgres.',
}

export default async function AdminEnvironmentPage() {
  const session = await getAdminSession()
  const isDevAdmin = userIsDeveloperAdmin(session?.user)

  if (!isDevAdmin) {
    return (
      <section className="admin-section">
        <h2>Environment</h2>
        <p className="lede admin-lede">
          Developer-admin only (same gate as script-capable Page Settings). Ask a platform owner to
          add your email to <code>STARFORGE_DEVELOPER_ADMIN_EMAILS</code>. An empty list grants
          nobody in production (fail-closed); outside production all app admins qualify.
        </p>
        <p>
          <Link href="/admin/site-chrome">← Chrome</Link>
        </p>
      </section>
    )
  }

  // Ensure bootstrap promotion already ran in layout; re-check developer gate.
  await requireDeveloperAdmin()

  const [gate, snapshot] = await Promise.all([readEnvEditorGate(), loadEnvEditorSnapshot()])
  const email = session?.user?.email ?? ''

  return (
    <section className="admin-section">
      <h2>Environment</h2>
      <p className="lede admin-lede">
        Writes the Environment file for this process: live installs use <code>.env</code> in the
        Starforge directory; local <code>next dev</code> uses <code>.env.local</code>. Secrets stay
        out of Chrome / Settings / Postgres. Captcha and mail <em>policy</em> stay under{' '}
        <Link href="/admin/site-chrome">Chrome</Link>; secret <em>values</em> live here.
        Restart the Node process after writes so Next reloads env.
      </p>

      {!gate.unlocked ? (
        <EnvironmentGateForm email={email} />
      ) : (
        <EnvironmentEditorForm snapshot={snapshot} expiresAt={gate.expiresAt} />
      )}
    </section>
  )
}
