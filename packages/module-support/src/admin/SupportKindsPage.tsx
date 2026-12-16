import React from 'react'
import { redirect } from 'next/navigation'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'
import { listFormDefinitions } from '@/modules/forms/api.server'

import { bindSupportEmailStarterDefaults } from '../email-starters'
import { ensureSeededKinds, listKindsInStore } from '../kinds-store'
import { KindsManager } from './kinds-manager'
import { SupportAdminNav } from './support-admin-nav'

export const metadata = {
  title: 'Kinds — Support — Starforge',
  description: 'Support ticket kind catalog.',
}

/** product:support — admin kind catalog (S2). */
export default async function SupportKindsPage() {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.support)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.support', 'edit')
  if (!session) {
    redirect('/admin')
  }

  await ensureSeededKinds().catch(() => [])
  await bindSupportEmailStarterDefaults().catch(() => null)
  const kinds = await listKindsInStore().catch(() => [])
  const formOptions = await listFormDefinitions()
    .then((rows) =>
      rows.map((row) => ({
        id: row.id,
        label: row.label?.trim() || row.id,
      })),
    )
    .catch(() => [] as Array<{ id: string; label: string }>)

  return (
    <section className="admin-section admin-layouts-full">
      <SupportAdminNav active="kinds" />
      <h2>Kinds</h2>
      <p className="lede admin-lede">
        Ticket kind catalog. Forms owns the fields. A kind stores the definition id, who may
        open, due hours, status labels for the five fixed statuses, and optional Email Manager
        template ids. Deactivating keeps the row; delete is refused when a ticket uses the key.
      </p>
      <KindsManager
        kinds={kinds.map((row) => ({
          id: row.id,
          key: row.key,
          label: row.label,
          enabled: row.enabled,
          formDefinitionId: row.formDefinitionId,
          whoMayOpen: row.whoMayOpen,
          dueHours: row.dueHours,
          statusLabels: row.statusLabels,
          templateReceivedId: row.templateReceivedId,
          templateAnsweredId: row.templateAnsweredId,
          templateClosedId: row.templateClosedId,
          sortOrder: row.sortOrder,
          updatedAt: row.updatedAt.toISOString(),
        }))}
        formOptions={formOptions}
      />
    </section>
  )
}
