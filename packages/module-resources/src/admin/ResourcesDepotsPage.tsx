import React from 'react'
import { redirect } from 'next/navigation'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { listDepotsInStore } from '../depots-store'
import { DepotsManager } from './depots-manager'
import { ResourcesAdminNav } from './resources-admin-nav'

export const metadata = {
  title: 'Depots — Resources — Starforge',
  description: 'Resources depot key list.',
}

/** product:resources — admin depot key catalog (R1). */
export default async function ResourcesDepotsPage() {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.resources)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.resources', 'edit')
  if (!session) {
    redirect('/admin')
  }

  const depots = await listDepotsInStore().catch(() => [])

  return (
    <section className="admin-section admin-layouts-full">
      <ResourcesAdminNav active="depots" />
      <h2>Depots</h2>
      <p className="lede admin-lede">
        Depot key list used while Fleet is off. When Fleet is on, published stations replace this
        list for pickers. Do not copy Fleet station columns here.
      </p>
      <DepotsManager
        depots={depots.map((row) => ({
          id: row.id,
          key: row.key,
          label: row.label,
          updatedAt: row.updatedAt.toISOString(),
        }))}
      />
    </section>
  )
}
