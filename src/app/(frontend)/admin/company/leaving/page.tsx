import React from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { getAccessViewer, viewerMayAccessAdminResource } from '@/core/acl/access'
import { decideCompanyHomeAccess } from '@/core/company-home/access'
import { decideLeavingMoveAccess } from '@/core/company-home/leaving-rules'
import { loadLeavingSections } from '@/core/company-home/load-leaving'
import type { LeavingSections } from '@/core/company-home/leaving-types'
import { COMPANY_HOME_ACL_KEYS } from '@/core/company-home/types'

import { CompanyAdminNav } from '../company-admin-nav'
import { LeavingMoveForm } from './move-form'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Leaving — Starforge',
  description:
    'What is still open for one driver. Reads through pack doors. Stores nothing.',
}

type Search = Promise<{ userId?: string }>

function NoneLine() {
  return <p className="settings-hint">None.</p>
}

function HeldItemsCard({ rows }: { rows: NonNullable<LeavingSections['heldItems']> }) {
  return (
    <article className="page-settings-panel" data-section="held-items">
      <header className="page-settings-panel-head">
        <h3>Held items</h3>
      </header>
      <div className="page-settings-panel-body">
        {rows.length === 0 ? (
          <NoneLine />
        ) : (
          <ul className="sf-leaving-list">
            {rows.map((row, i) => (
              <li key={`${row.label}-${row.status}-${i}`}>
                {row.label} — {row.status}
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  )
}

function VehicleAccessCard({
  rows,
}: {
  rows: NonNullable<LeavingSections['vehicleAccess']>
}) {
  return (
    <article className="page-settings-panel" data-section="vehicle-access">
      <header className="page-settings-panel-head">
        <h3>Vehicle access</h3>
      </header>
      <div className="page-settings-panel-body">
        {rows.length === 0 ? (
          <NoneLine />
        ) : (
          <ul className="sf-leaving-list">
            {rows.map((row, i) => (
              <li key={`${row.plate}-${row.access}-${i}`}>
                {row.plate} — {row.access}
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  )
}

function OpenTicketsCard({
  rows,
}: {
  rows: NonNullable<LeavingSections['openTickets']>
}) {
  return (
    <article className="page-settings-panel" data-section="open-tickets">
      <header className="page-settings-panel-head">
        <h3>Open tickets</h3>
      </header>
      <div className="page-settings-panel-body">
        {rows.length === 0 ? (
          <NoneLine />
        ) : (
          <ul className="sf-leaving-list">
            {rows.map((row, i) => (
              <li key={`${row.title}-${row.status}-${i}`}>
                {row.title} — {row.status}
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  )
}

function ContractCard({
  contract,
}: {
  contract: NonNullable<LeavingSections['contract']>
}) {
  return (
    <article className="page-settings-panel" data-section="contract">
      <header className="page-settings-panel-head">
        <h3>Contract</h3>
      </header>
      <div className="page-settings-panel-body">
        {contract.kind === 'none' ? (
          <p className="settings-hint">No contract.</p>
        ) : (
          <p>Status: {contract.status}</p>
        )}
      </div>
    </article>
  )
}

function OnboardingStatusCard({
  onboarding,
  userId,
  canMove,
}: {
  onboarding: NonNullable<LeavingSections['onboarding']>
  userId: string
  canMove: boolean
}) {
  const showMove = canMove && Boolean(onboarding.inactiveStatusId)
  return (
    <article className="page-settings-panel" data-section="onboarding-status">
      <header className="page-settings-panel-head">
        <h3>Onboarding status</h3>
      </header>
      <div className="page-settings-panel-body">
        <p>{onboarding.statusLabel}</p>
        {showMove ? <LeavingMoveForm userId={userId} /> : null}
      </div>
    </article>
  )
}

/**
 * Core Leaving — `/admin/company/leaving`.
 * One driver. Lists what is still open. Stores nothing.
 */
export default async function AdminCompanyLeavingPage({
  searchParams,
}: {
  searchParams: Search
}) {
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

  const query = await searchParams
  const userId = String(query.userId ?? '').trim()

  const hasOnboardingEdit = await viewerMayAccessAdminResource(
    viewer,
    'admin.onboarding',
    'edit',
  ).catch(() => false)
  const canMove = decideLeavingMoveAccess({
    isAppAdmin: Boolean(viewer.isAppAdmin),
    hasOnboardingEdit,
  })

  let sections: LeavingSections = {}
  if (userId) {
    const { loadModuleDoor } = await import('@/generated/module-registry.server')
    sections = await loadLeavingSections({
      userId,
      viewer,
      loadDoor: loadModuleDoor,
    })
  }

  return (
    <section className="admin-section admin-layouts-full">
      <CompanyAdminNav active="leaving" />
      <h2>Leaving</h2>
      <p className="lede admin-lede">
        What is still open for one driver. Each pack contributes through its door. A pack
        that is off shows nothing here. This page stores nothing.
      </p>

      <form method="get" action="/admin/company/leaving" className="page-settings-panel">
        <header className="page-settings-panel-head">
          <h3>Driver</h3>
        </header>
        <div className="page-settings-panel-body">
          <label className="settings-field">
            <span>User id</span>
            <div className="admin-control-row">
              <input
                type="text"
                name="userId"
                defaultValue={userId}
                placeholder="Core user id"
                autoComplete="off"
              />
              <button type="submit" className="gantry-toolbar-btn">
                Load
              </button>
            </div>
          </label>
          {!userId ? (
            <p className="settings-hint">Enter a user id to load held items, access, tickets, contract, and status.</p>
          ) : null}
        </div>
      </form>

      {userId ? (
        <div className="admin-settings-mosaic sf-company-home-mosaic">
          {sections.heldItems !== undefined ? (
            <HeldItemsCard rows={sections.heldItems} />
          ) : null}
          {sections.vehicleAccess !== undefined ? (
            <VehicleAccessCard rows={sections.vehicleAccess} />
          ) : null}
          {sections.openTickets !== undefined ? (
            <OpenTicketsCard rows={sections.openTickets} />
          ) : null}
          {sections.contract !== undefined ? (
            <ContractCard contract={sections.contract} />
          ) : null}
          {sections.onboarding !== undefined ? (
            <OnboardingStatusCard
              onboarding={sections.onboarding}
              userId={userId}
              canMove={canMove}
            />
          ) : null}
          {sections.heldItems === undefined &&
          sections.vehicleAccess === undefined &&
          sections.openTickets === undefined &&
          sections.contract === undefined &&
          sections.onboarding === undefined ? (
            <p className="settings-hint">
              No company packs are on, or none returned a section. Turn on Onboarding, Fleet,
              Support, Resources, or Documents under{' '}
              <Link href="/admin/settings">Settings → Modules</Link>.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
