import React from 'react'
import { redirect } from 'next/navigation'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { listTypesInStore } from '../types-store'
import { ResourcesAdminNav } from './resources-admin-nav'
import { TypesManager } from './types-manager'

export const metadata = {
  title: 'Types — Resources — Starforge',
  description: 'Resource type catalog.',
}

/** product:resources — admin type catalog (R1). */
export default async function ResourcesTypesPage() {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.resources)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.resources', 'edit')
  if (!session) {
    redirect('/admin')
  }

  const types = await listTypesInStore().catch(() => [])

  return (
    <section className="admin-section admin-layouts-full">
      <ResourcesAdminNav active="types" />
      <h2>Types</h2>
      <p className="lede admin-lede">
        Resource type catalog. Tracking is individual or counted. Size options are labels for
        counted types only. Deactivating keeps the row; delete is refused when an item uses the
        type. No PIN, card number, phone, or fuel card fields.
      </p>
      <TypesManager
        types={types.map((row) => ({
          id: row.id,
          key: row.key,
          label: row.label,
          tracking: row.tracking,
          enabled: row.enabled,
          handoverDocumentRequired: row.handoverDocumentRequired,
          sizeOptions: row.sizeOptions,
          updatedAt: row.updatedAt.toISOString(),
        }))}
      />
    </section>
  )
}
