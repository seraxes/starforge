import React from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { getAccessViewer, viewerMayAccessAdminResource } from '@/core/acl/access'
import { decideCompanyHomeAccess } from '@/core/company-home/access'
import { loadCompanyHomeRows } from '@/core/company-home/load-rows'
import {
  COMPANY_HOME_ACL_KEYS,
  type CompanyHomeRow,
} from '@/core/company-home/types'

import { CompanyAdminNav } from './company-admin-nav'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Company home — Starforge',
  description: 'What needs attention today. Counts and links from each pack. Stores nothing.',
}

function RowCard({ row }: { row: CompanyHomeRow }) {
  const warning = row.tone === 'warning'
  return (
    <article
      className={`page-settings-panel${warning ? ' sf-company-home-row-warning' : ''}`}
      data-row-key={row.key}
      data-tone={row.tone}
    >
      <header className="page-settings-panel-head">
        <h3>{row.label}</h3>
      </header>
      <div className="page-settings-panel-body">
        <p className="sf-company-home-count">{row.count}</p>
        <div className="page-settings-actions">
          <Link href={row.href} className="gantry-toolbar-btn">
            Open
          </Link>
        </div>
      </div>
    </article>
  )
}

/**
 * Core Company home — `/admin/company`.
 * Replaces Coming up. Not the Core Dashboard at `/admin`. Stores nothing.
 */
export default async function AdminCompanyHomePage() {
  const viewer = await getAccessViewer()
  if (!viewer.isRegistered) {
    redirect('/admin/login')
  }

  const packView: Partial<Record<(typeof COMPANY_HOME_ACL_KEYS)[number], boolean>> = {}
  for (const key of COMPANY_HOME_ACL_KEYS) {
    packView[key] = await viewerMayAccessAdminResource(viewer, key, 'view').catch(() => false)
  }
  if (!decideCompanyHomeAccess({ isAppAdmin: Boolean(viewer.isAppAdmin), packView })) {
    redirect('/admin')
  }

  const { loadModuleDoor } = await import('@/generated/module-registry.server')
  const rows = await loadCompanyHomeRows({
    viewer,
    loadDoor: loadModuleDoor,
  })

  return (
    <section className="admin-section admin-layouts-full">
      <CompanyAdminNav active="home" />
      <h2>Company home</h2>
      <p className="lede admin-lede">
        What needs attention today. Each pack contributes its own counts and links. A pack that is
        off shows nothing here. This page stores nothing.
      </p>
      {rows.length === 0 ? (
        <p className="settings-hint">
          No company packs are on, or none returned rows. Turn on Onboarding, Fleet, Support, or
          Resources under <Link href="/admin/settings">Settings → Modules</Link>.
        </p>
      ) : (
        <div className="admin-settings-mosaic sf-company-home-mosaic">
          {rows.map((row) => (
            <RowCard key={row.key} row={row} />
          ))}
        </div>
      )}
    </section>
  )
}
