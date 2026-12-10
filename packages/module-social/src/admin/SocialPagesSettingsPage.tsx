import React from 'react'
import Link from 'next/link'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { socialPackAdminPage } from '../pack-settings'
import { listAdminPages } from '../pages-store'
import { loadSocialModuleSettings } from '../settings'
import { SocialAdminNav } from './social-admin-nav'
import { SocialPagesSettingsForm } from './social-pages-settings-form'

export const metadata = {
  title: 'Social pages — Starforge',
  description: 'Social pages creation rules, likes, and verified list.',
}

/** product:social pages admin (slice 15d + page wizard slice 7). */
export default async function SocialPagesSettingsPage() {
  const site = await getSiteSettings()
  const on = isCatalogModuleEnabled(site, MODULE_IDS.social)
  const page = socialPackAdminPage(on)

  if (page.mode === 'disabled-notice') {
    return (
      <section className="admin-section admin-layouts-full">
        <SocialAdminNav active="pages" />
        <h2>Pages</h2>
        <p className="lede admin-lede">
          Creation rules, likes, and the verified page list. Module on/off:{' '}
          <Link href="/admin/settings">Settings → Modules</Link>.
        </p>
        <div className="admin-settings-mosaic">
          <div className="page-settings-panel">
            <div className="page-settings-panel-head">
              <h3>Status</h3>
            </div>
            <div className="page-settings-panel-body">
              <p className="layout-muted settings-hint">{page.notice}</p>
              <p>
                <Link href="/admin/settings">Settings → Modules</Link>
              </p>
            </div>
          </div>
        </div>
      </section>
    )
  }

  const [loaded, directory] = await Promise.all([
    loadSocialModuleSettings(),
    listAdminPages({ limit: 100 }),
  ])

  return (
    <section className="admin-section admin-layouts-full">
      <SocialAdminNav active="pages" />
      <h2>Pages</h2>
      <p className="lede admin-lede">
        Creation rules, likes, and the page list. Edit stays under{' '}
        <code>/admin/social/pages/[id]</code>. Pending handles:{' '}
        <Link href="/admin/social/pages/handles">Page handles</Link>. Module
        on/off: <Link href="/admin/settings">Settings → Modules</Link>.
      </p>
      {loaded.isFallback ? (
        <p className="layout-muted">
          Using code defaults (source: {loaded.source}). Run <code>npm run db:migrate</code> if{' '}
          <code>sf_module_settings</code> is missing.
        </p>
      ) : null}
      <SocialPagesSettingsForm
        settings={loaded.settings}
        pages={directory.map(({ page: row, activeHandle, listed }) => ({
          id: row.id,
          name: row.name,
          status: row.status,
          categoryId: row.categoryId ?? '',
          handle: activeHandle ?? '',
          listed,
          ownerUserId: row.ownerUserId,
          sitePageId: row.sitePageId ?? '',
          verifiedAt: row.verifiedAt?.toISOString() ?? '',
        }))}
      />
    </section>
  )
}
