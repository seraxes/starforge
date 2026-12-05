import React from 'react'
import { redirect } from 'next/navigation'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { getOwnVehicleInStore, listStationsInStore, listVehiclesInStore } from '../store'
import { FleetAdminNav } from './fleet-admin-nav'
import { VehiclesManager } from './vehicles-manager'

export const metadata = {
  title: 'Vehicles — Fleet — Starforge',
  description: 'Fleet vehicles and own-vehicle singleton.',
}

/** product:fleet — admin vehicles. */
export default async function FleetVehiclesPage() {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.fleet)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.fleet', 'edit')
  if (!session) {
    redirect('/admin')
  }

  const [vehicles, stations, own] = await Promise.all([
    listVehiclesInStore().catch(() => []),
    listStationsInStore().catch(() => []),
    getOwnVehicleInStore().catch(() => null),
  ])

  return (
    <section className="admin-section admin-layouts-full">
      <FleetAdminNav current="vehicles" />
      <h2>Vehicles</h2>
      <p className="lede admin-lede">
        Fleet cars store plate, status, phone and fuel-card last four digits, and Media ids for
        registration and insurance. Own vehicle is a singleton — bookings use an empty vehicle id.
      </p>
      {own ? (
        <p className="settings-hint">
          Own vehicle coordinator: {own.own.coordinatorUserId || '(none)'} · managers:{' '}
          {own.managers.length}
        </p>
      ) : null}
      <VehiclesManager
        vehicles={vehicles}
        stations={stations.map((s) => ({
          id: s.id,
          shortName: s.shortName,
          title: s.title,
        }))}
      />
    </section>
  )
}
