import React from 'react'

import { getAdminSession } from '@/core/auth/admin-session'
import { userIsAppAdmin } from '@/core/auth/admin'
import {
  loadModulesAdminPageData,
  readModulesTaskProgressFromDisk,
} from '@/core/modules/modules-admin/load'
import { buildModulesAdminView } from '@/core/modules/modules-admin/view-model'
import { ModulesManager } from './modules-manager'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Module Manager — Starforge',
  description: 'Install, update, or remove Core, modules, and particles.',
}

export default async function AdminSettingsModulesPage() {
  const session = await getAdminSession()

  const isAppAdmin = userIsAppAdmin(session?.user)
  const data = loadModulesAdminPageData()
  const view = buildModulesAdminView({
    plan: data.plan,
    check: data.check,
    allowlist: data.allowlist,
  })
  const initialProgress = isAppAdmin ? readModulesTaskProgressFromDisk() : null

  return (
    <section className="admin-section admin-layouts-full">
      <h2>Module Manager</h2>
      <p className="lede admin-lede">
        Install, update, or remove Core and each optional module or particle.
        One click is one row. The list comes from the last git{' '}
        <code>stable</code> check.
      </p>

      <div className="admin-settings-mosaic">
        <ModulesManager
          view={view}
          isAppAdmin={isAppAdmin}
          initialProgress={initialProgress}
        />
      </div>
    </section>
  )
}
