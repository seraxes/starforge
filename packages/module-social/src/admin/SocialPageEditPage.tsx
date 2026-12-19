import React from 'react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import {
  getAccessViewer,
  viewerMayAccessAdminResource,
} from '@/core/acl/access'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import {
  DEFAULT_IMAGE_FRAME,
  normalizeImageFrame,
} from '@/modules/media/api'

import { readEntityCoverFrame } from '../groups'
import { pageHref } from '../pages'
import { findPage } from '../pages-store'
import { socialPackAdminPage } from '../pack-settings'
import { SocialAdminNav } from './social-admin-nav'
import { SocialPageEditForm } from './social-page-edit-form'

export const metadata = {
  title: 'Edit social page — Starforge',
  description: 'Staff editor for a Social page.',
}

type Params = Promise<{ id: string }>

/** product:social — admin page editor (stays under /admin; not the public wizard). */
export default async function SocialPageEditPage({
  params,
}: {
  params: Params
}) {
  const site = await getSiteSettings()
  const on = isCatalogModuleEnabled(site, MODULE_IDS.social)
  const packPage = socialPackAdminPage(on)

  const { id: rawId } = await params
  const id = (rawId || '').trim()
  if (!id) notFound()

  const viewer = await getAccessViewer()
  const isStaff =
    Boolean(viewer.userId) &&
    (viewer.isAppAdmin ||
      (await viewerMayAccessAdminResource(viewer, 'admin.social', 'edit')))
  if (!viewer.userId || !isStaff) {
    redirect('/admin/social/pages')
  }

  if (packPage.mode === 'disabled-notice') {
    return (
      <section className="admin-section admin-layouts-full">
        <SocialAdminNav active="pages" />
        <p className="sf-events-editor-back">
          <Link href="/admin/social/pages">← Pages</Link>
        </p>
        <h2>Edit page</h2>
        <div className="admin-settings-mosaic">
          <div className="page-settings-panel">
            <div className="page-settings-panel-head">
              <h3>Status</h3>
            </div>
            <div className="page-settings-panel-body">
              <p className="layout-muted settings-hint">{packPage.notice}</p>
              <p>
                <Link href="/admin/settings">Settings → Modules</Link>
              </p>
            </div>
          </div>
        </div>
      </section>
    )
  }

  const page = await findPage(id)
  if (!page) notFound()

  const avatarRaw = page.extensions?.avatarFrame
  const avatarFrame = normalizeImageFrame(
    avatarRaw && typeof avatarRaw === 'object'
      ? avatarRaw
      : DEFAULT_IMAGE_FRAME,
  )
  const coverFrame = readEntityCoverFrame(page.extensions)

  return (
    <section className="admin-section admin-layouts-full">
      <SocialAdminNav active="pages" />
      <p className="sf-events-editor-back">
        <Link href="/admin/social/pages">← Pages</Link>
      </p>
      <h2>Edit · {page.name || page.id}</h2>
      <p className="lede admin-lede">
        Staff page editor. Members edit on the public page. Save stays here —
        never opens the public wizard.
      </p>
      <SocialPageEditForm
        page={{
          id: page.id,
          name: page.name,
          description: page.description,
          categoryId: page.categoryId,
          avatarMediaId: page.avatarMediaId,
          coverMediaId: page.coverMediaId,
          sitePageId: page.sitePageId,
          status: page.status,
          email: page.email,
          telephone: page.telephone,
          website: page.website,
          whatsapp: page.whatsapp,
          tiktok: page.tiktok,
          instagram: page.instagram,
          avatarFrame,
          coverFrame,
        }}
        publicHref={pageHref(page.slug || page.id)}
      />
    </section>
  )
}
