import React from 'react'
import { redirect } from 'next/navigation'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { listLeaveInStore } from '../store'
import { FleetAdminNav } from './fleet-admin-nav'
import { LeaveManager } from './leave-manager'

export const metadata = {
  title: 'Leave — Fleet — Starforge',
  description: 'Fleet leave days.',
}

/** product:fleet — admin leave. */
export default async function FleetLeavePage() {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.fleet)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.fleet', 'edit')
  if (!session) {
    redirect('/admin')
  }

  const leave = await listLeaveInStore().catch(() => [])

  return (
    <section className="admin-section admin-layouts-full">
      <FleetAdminNav current="leave" />
      <h2>Leave</h2>
      <p className="lede admin-lede">
        User id + date. Blocks a new occupying booking for that driver and day. Does not cancel a
        shift already there. A second row for the same person and day is refused.
      </p>
      <LeaveManager leave={leave} />
    </section>
  )
}
