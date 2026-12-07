import React from 'react'
import Link from 'next/link'

import { getAdminSession } from '@/core/auth/admin-session'
import { userIsAppAdmin } from '@/core/auth/admin'
import { loadModulesAdminPageData } from '@/core/modules/modules-admin/load'
import { buildModulesAdminView } from '@/core/modules/modules-admin/view-model'
import { listNavMenus } from '@/core/nav'
import { getSiteSettingsLive } from '@/core/settings'

import { ModulesManager } from './modules-manager'
import { SettingsForm } from './settings-form'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Settings — Modules — Starforge',
  description:
    'Install, update, or remove modules and Core; primary nav menu assignment.',
}

export default async function AdminSettingsModulesPage() {
  const [settings, navMenus, session] = await Promise.all([
    getSiteSettingsLive(),
    listNavMenus(),
    getAdminSession(),
  ])

  const isAppAdmin = userIsAppAdmin(session?.user)
  const data = loadModulesAdminPageData()
  const view = buildModulesAdminView({
    plan: data.plan,
    check: data.check,
    allowlist: data.allowlist,
  })

  return (
    <section className="admin-section">
      <h2>Settings — Modules</h2>
      <p className="lede admin-lede">
        Installable Core and packs from the last git <code>stable</code> check,
        plus which Navigation menu is the public primary. Admin autosave debounce
        lives under <Link href="/admin/settings/admin-ux">Admin UX</Link>;
        registration under{' '}
        <Link href="/admin/settings/auth">Auth & registration</Link>; captcha
        under <Link href="/admin/settings/security">Security</Link>. Site name,
        offline, robots, cookies, and email live under{' '}
        <Link href="/admin/site-chrome">Chrome</Link>.
      </p>

      <div className="admin-settings-mosaic">
        <ModulesManager view={view} isAppAdmin={isAppAdmin} />
      </div>

      <SettingsForm
        siteName={settings.siteName}
        primaryNavMenuId={settings.primaryNavMenuId}
        navMenus={navMenus.map((m) => ({
          id: m.id,
          label: m.label,
          itemCount: m.itemCount,
        }))}
      />
    </section>
  )
}
