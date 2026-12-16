import React from 'react'
import { redirect } from 'next/navigation'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { listHomeRunClaimsInStore, listShiftsInStore } from '../store'
import { FleetAdminNav } from './fleet-admin-nav'
import { HomeRunManager } from './home-run-manager'

export const metadata = {
  title: 'Home-run — Fleet — Starforge',
  description: 'Fleet home-run claims.',
}

/** product:fleet — admin home-run claims. */
export default async function FleetHomeRunPage() {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.fleet)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.fleet', 'edit')
  if (!session) {
    redirect('/admin')
  }

  const [claims, shifts] = await Promise.all([
    listHomeRunClaimsInStore().catch(() => []),
    listShiftsInStore().catch(() => []),
  ])

  const priorityShifts = shifts.filter((s) => s.access === 'priority')

  return (
    <section className="admin-section admin-layouts-full">
      <FleetAdminNav current="home-run" />
      <h2>Home-run</h2>
      <p className="lede admin-lede">
        One claim per priority shift. Requires the Onboarding home-run allow fact. Figure stays on
        the claim — no Ledger or payment post. Cancel or reject of the shift deletes the claim.
      </p>
      <HomeRunManager claims={claims} shifts={priorityShifts} />
    </section>
  )
}
