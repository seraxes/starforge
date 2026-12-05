import React from 'react'
import { redirect } from 'next/navigation'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { latestIssueMediaIdForItem, listItemsInStore } from '../items-store'
import { listTypesInStore } from '../types-store'
import { ItemsManager } from './items-manager'
import { ResourcesAdminNav } from './resources-admin-nav'

export const metadata = {
  title: 'Items — Resources — Starforge',
  description: 'Individual resource items.',
}

/** product:resources — admin individual items (R1). */
export default async function ResourcesItemsPage() {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.resources)) {
    redirect('/admin/settings')
  }

  const session = await requireAdminArea('admin.resources', 'edit')
  if (!session) {
    redirect('/admin')
  }

  const [items, types] = await Promise.all([
    listItemsInStore().catch(() => []),
    listTypesInStore().catch(() => []),
  ])

  const issueMediaIds = await Promise.all(
    items.map(async (row) => {
      try {
        return await latestIssueMediaIdForItem(row.id)
      } catch {
        return ''
      }
    }),
  )

  return (
    <section className="admin-section admin-layouts-full">
      <ResourcesAdminNav active="items" />
      <h2>Items</h2>
      <p className="lede admin-lede">
        Individual items. A new item is in stock with no holder. Issue, return, transfer, and
        lost write the movement log. Car phone and fuel card stay on the Fleet vehicle.
      </p>
      <ItemsManager
        items={items.map((row, index) => ({
          id: row.id,
          typeId: row.typeId,
          label: row.label,
          note: row.note,
          status: row.status,
          holderKind: row.holderKind,
          holderId: row.holderId,
          issueMediaId: issueMediaIds[index] ?? '',
          updatedAt: row.updatedAt.toISOString(),
        }))}
        types={types.map((row) => ({
          id: row.id,
          key: row.key,
          label: row.label,
          enabled: row.enabled,
        }))}
      />
    </section>
  )
}
