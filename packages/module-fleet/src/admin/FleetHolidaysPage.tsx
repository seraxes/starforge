import React from 'react'
import { redirect } from 'next/navigation'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { ensureSeededEasterHolidays, listHolidaysInStore } from '../store'
import { FleetAdminNav } from './fleet-admin-nav'
import { HolidaysManager } from './holidays-manager'

export const metadata = {
  title: 'Holidays — Fleet — Starforge',
  description: 'Fleet holidays.',
}

/** product:fleet — admin holidays. */
export default async function FleetHolidaysPage() {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.fleet)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.fleet', 'edit')
  if (!session) {
    redirect('/admin')
  }

  await ensureSeededEasterHolidays().catch(() => [])
  const holidays = await listHolidaysInStore().catch(() => [])

  return (
    <section className="admin-section admin-layouts-full">
      <FleetAdminNav current="holidays" />
      <h2>Holidays</h2>
      <p className="lede admin-lede">
        Annual, once, or Easter-offset holidays. A holiday does not refuse a booking. Coverage skips
        that date. Easter offsets −2, 1, and 50 seed when absent.
      </p>
      <HolidaysManager holidays={holidays} />
    </section>
  )
}
