import React from 'react'
import { redirect } from 'next/navigation'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import {
  listRentalCompaniesInStore,
  listRentalsInStore,
  listVehiclesInStore,
} from '../store'
import { FleetAdminNav } from './fleet-admin-nav'
import { RentalsManager } from './rentals-manager'

export const metadata = {
  title: 'Rentals — Fleet — Starforge',
  description: 'Fleet company rentals.',
}

/** product:fleet — admin rentals. */
export default async function FleetRentalsPage() {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.fleet)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.fleet', 'edit')
  if (!session) {
    redirect('/admin')
  }

  const [companies, rentals, vehicles] = await Promise.all([
    listRentalCompaniesInStore().catch(() => []),
    listRentalsInStore().catch(() => []),
    listVehiclesInStore().catch(() => []),
  ])

  return (
    <section className="admin-section admin-layouts-full">
      <FleetAdminNav current="rentals" />
      <h2>Rentals</h2>
      <p className="lede admin-lede">
        Rental companies and vehicle-day cells. A rented cell cannot be booked. Own vehicle (empty
        vehicle id) is not a rental.
      </p>
      <RentalsManager companies={companies} rentals={rentals} vehicles={vehicles} />
    </section>
  )
}
