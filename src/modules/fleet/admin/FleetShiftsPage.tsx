import React from 'react'
import { redirect } from 'next/navigation'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { ensureSeededShiftTypes, listShiftsInStore } from '../store'
import { FleetAdminNav } from './fleet-admin-nav'
import { ShiftsManager } from './shifts-manager'

export const metadata = {
  title: 'Shifts — Fleet — Starforge',
  description: 'Fleet shifts and shift-type catalog.',
}

/** product:fleet — admin shifts list (no dispatcher grid in slice 2). */
export default async function FleetShiftsPage() {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.fleet)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.fleet', 'edit')
  if (!session) {
    redirect('/admin')
  }

  const shiftTypes = await ensureSeededShiftTypes().catch(() => [])
  const shifts = await listShiftsInStore().catch(() => [])

  return (
    <section className="admin-section admin-layouts-full">
      <FleetAdminNav current="shifts" />
      <h2>Shifts</h2>
      <p className="lede admin-lede">
        One day, one vehicle, one driver. Bookable comes from Onboarding’s door. No dispatcher grid
        or driver calendar in this slice.
      </p>
      <ShiftsManager
        shifts={shifts.map((s) => ({
          id: s.id,
          date: s.date,
          vehicleId: s.vehicleId,
          stationId: s.stationId,
          driverUserId: s.driverUserId,
          shiftTypeKey: s.shiftTypeKey,
          status: s.status,
          access: s.access,
          requestedStart: s.requestedStart,
        }))}
        shiftTypes={shiftTypes.map((t) => ({
          key: t.key,
          label: t.label,
          managerOnly: t.managerOnly,
          enabled: t.enabled,
        }))}
      />
    </section>
  )
}
