import React from 'react'
import { redirect } from 'next/navigation'

import { DEFAULT_NAV_MENU_ID, listNavMenus } from '@/core/nav'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { SettingsForm } from '../settings/settings-form'
import { NavMenusManager } from './nav-menus-manager'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Navigation — Starforge',
  description: 'Navigation sets (menus) and menu items for the public site.',
}

export default async function AdminNavPage() {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.primaryNav)) {
    redirect('/admin/settings')
  }

  const menus = await listNavMenus()

  return (
    <section className="admin-section admin-layouts-full">
      <h2>Navigation</h2>
      <p className="lede admin-lede">
        Top-level navigation manager (sibling of Users / Settings / Layouts) — named{' '}
        <strong>navigation sets</strong> with their own items: CMS page or URL, reorder, copy/paste.
        The primary menu for the public header is chosen on this page. Storage:{' '}
        <code>sf_nav_menus</code>. Default set id: <code>{DEFAULT_NAV_MENU_ID}</code>. Mark one
        item as <strong>Root</strong> to choose what <code>/{'{locale}'}</code> opens. Until then
        that URL is the page slug <code>home</code>.
      </p>
      <SettingsForm
        siteName={settings.siteName}
        primaryNavMenuId={settings.primaryNavMenuId}
        navMenus={menus.map((m) => ({
          id: m.id,
          label: m.label,
          itemCount: m.itemCount,
        }))}
      />
      <NavMenusManager
        primaryNavMenuId={settings.primaryNavMenuId}
        menus={menus.map((m) => ({
          id: m.id,
          label: m.label,
          updatedAt: m.updatedAt.toISOString(),
          itemCount: m.itemCount,
          isDefault: m.id === DEFAULT_NAV_MENU_ID,
          isSitePrimary: m.id === settings.primaryNavMenuId,
        }))}
      />
    </section>
  )
}
