import React from 'react'
import Link from 'next/link'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { listPendingPageHandles } from '../pages-store'
import { socialPackAdminPage } from '../pack-settings'
import { SocialAdminNav } from './social-admin-nav'
import { SocialPageHandlesQueue } from './SocialPageHandlesQueue'

export const metadata = {
  title: 'Social page handles — Starforge',
  description: 'Pending page handle review queue.',
}

/** product:social page-handle queue (not /admin/social/pending posts). */
export default async function SocialPageHandlesPage() {
  const site = await getSiteSettings()
  const on = isCatalogModuleEnabled(site, MODULE_IDS.social)
  const page = socialPackAdminPage(on)

  if (page.mode === 'disabled-notice') {
    return (
      <section className="admin-section admin-layouts-full">
        <SocialAdminNav active="pages" />
        <p className="sf-events-editor-back">
          <Link href="/admin/social/pages">← Pages</Link>
        </p>
        <h2>Page handles</h2>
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

  const pending = await listPendingPageHandles({ limit: 100 })
  const rows = pending.map(({ pending: hold, page: pageRow }) => ({
    pageId: hold.entityId,
    pageName: pageRow?.name ?? '',
    handle: hold.handle,
    requesterUserId: hold.requesterUserId,
    createdAt: hold.createdAt.toISOString(),
    pageStatus: pageRow?.status ?? 'missing',
  }))

  return (
    <section className="admin-section admin-layouts-full">
      <SocialAdminNav active="pages" />
      <p className="sf-events-editor-back">
        <Link href="/admin/social/pages">← Pages</Link>
      </p>
      <h2>Page handles</h2>
      <p className="lede admin-lede">
        Pending page handle requests only. Approve writes the active handle after a
        taken/reserved re-check; Reject releases the hold. Held posts stay on{' '}
        <Link href="/admin/social/pending">Pending</Link>.
      </p>
      <SocialPageHandlesQueue rows={rows} />
    </section>
  )
}
