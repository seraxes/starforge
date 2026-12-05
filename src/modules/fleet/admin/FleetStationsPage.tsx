import React from 'react'
import { redirect } from 'next/navigation'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { listStationsInStore } from '../store'
import { FleetAdminNav } from './fleet-admin-nav'
import { StationsManager } from './stations-manager'

export const metadata = {
  title: 'Stations — Fleet — Starforge',
  description: 'Fleet depot stations.',
}

/** product:fleet — admin stations. */
export default async function FleetStationsPage() {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.fleet)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.fleet', 'edit')
  if (!session) {
    redirect('/admin')
  }

  const stations = await listStationsInStore().catch(() => [])

  return (
    <section className="admin-section admin-layouts-full">
      <FleetAdminNav current="stations" />
      <h2>Stations</h2>
      <p className="lede admin-lede">
        Depot catalog. Short name, title, address, published flag, and dispatcher or supervisor
        contacts. No map coordinates in this slice.
      </p>
      <StationsManager stations={stations} />
    </section>
  )
}
