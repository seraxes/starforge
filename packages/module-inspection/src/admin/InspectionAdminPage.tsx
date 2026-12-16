import React from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { listTemplatesForAdmin, listTemplatesForNewRuns } from '../template-rules'
import { listItemsForTemplate, listTemplatesInStore } from '../templates-store'
import { listOpenRunsInStore } from '../runs-store'
import { RunsManager } from './runs-manager'
import { TemplatesManager } from './templates-manager'

export const metadata = {
  title: 'Inspection — Starforge',
  description: 'Checklist templates, items, and runs.',
}

/**
 * product:inspection — templates, items, and runs.
 * No public /account/inspections page. Door getHomeSummary is I4 (Company home).
 * Disabled templates stay on the template list; hidden from new runs.
 */
export default async function InspectionAdminPage() {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.inspection)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.inspection', 'edit')
  if (!session) {
    redirect('/admin')
  }

  const templatesRaw = await listTemplatesInStore().catch(() => [])
  const templates = listTemplatesForAdmin(templatesRaw)
  const forNewRuns = listTemplatesForNewRuns(templatesRaw)
  const withItems = await Promise.all(
    templates.map(async (row) => {
      const items = await listItemsForTemplate(row.id).catch(() => [])
      return {
        id: row.id,
        key: row.key,
        label: row.label,
        subjectKind: row.subjectKind,
        enabled: row.enabled,
        updatedAt: row.updatedAt.toISOString(),
        items: items.map((item) => ({
          id: item.id,
          templateId: item.templateId,
          sortOrder: item.sortOrder,
          label: item.label,
          response: item.response,
          required: item.required,
          updatedAt: item.updatedAt.toISOString(),
        })),
      }
    }),
  )

  const openRunsRaw = await listOpenRunsInStore().catch(() => [])
  const itemsByTemplateKey = new Map(
    withItems.map((row) => [
      row.key,
      row.items.map((item) => ({
        id: item.id,
        label: item.label,
        response: item.response,
        required: item.required,
        sortOrder: item.sortOrder,
      })),
    ]),
  )
  const templateIdByKey = new Map(withItems.map((row) => [row.key, row.id]))
  const openRuns = openRunsRaw.map((run) => ({
    id: run.id,
    templateKey: run.templateKey,
    templateId: templateIdByKey.get(run.templateKey) ?? null,
    subjectKind: run.subjectKind,
    subjectId: run.subjectId,
    subjectLabel: run.subjectLabel,
    startedAt: run.startedAt.toISOString(),
    items: itemsByTemplateKey.get(run.templateKey) ?? [],
  }))

  return (
    <section className="admin-section admin-layouts-full">
      <h2>Inspection</h2>
      <p className="lede admin-lede">
        Checklist templates, items, and runs. Deactivating keeps the template and hides it from new
        runs; this list still shows it. Delete is refused when a run uses the template. A failed
        run does not write another pack. Module on/off:{' '}
        <Link href="/admin/settings">Settings → Modules</Link>.
      </p>
      <RunsManager
        templatesForNewRuns={forNewRuns.map((row) => ({
          id: row.id,
          key: row.key,
          label: row.label,
          subjectKind: row.subjectKind,
          enabled: row.enabled,
        }))}
        openRuns={openRuns}
      />
      <TemplatesManager templates={withItems} />
    </section>
  )
}
