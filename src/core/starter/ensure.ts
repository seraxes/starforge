/**
 * Apply the base-install starter.
 * Idempotent. Does not run the demo seed and does not create users.
 */
import 'server-only'

import { createNavMenuItem } from '@/core/nav/document'
import {
  DEFAULT_NAV_MENU_ID,
  ensureDefaultNavMenuSeeded,
  loadNavMenu,
  saveNavMenuDocument,
} from '@/core/nav/store'
import { ensureDefaultLayoutSeeded } from '@/core/modules'
import { ensureGlobalPageChromeSeeded } from '@/core/page-settings'
import {
  ensureSiteSettingsDefaults,
  getSiteSettingsLive,
  setSiteRootItem,
} from '@/core/settings'
import { ensureSiteChromeSeeded } from '@/core/site-chrome'
import {
  loadModuleSettingsDocument,
  saveModuleSettingsDocument,
} from '@/core/modules/module-settings-store'

import {
  BASE_STARTER_LOGO_URL,
  BASE_STARTER_MENU_ITEM_ID,
  BASE_STARTER_MENU_LABEL,
  BASE_STARTER_PAGE_SLUG,
  BASE_STARTER_SETTINGS_ID,
  baseStarterWelcomePage,
  planBaseStarter,
  type BaseStarterPlan,
} from './plan'

type PagesStarterDoor = {
  findPageBySlug: (slug: string) => Promise<{ id: string } | null>
  listPages: (query: { limit: 10; page: 1 }) => Promise<{ total: number }>
  savePage: (input: ReturnType<typeof baseStarterWelcomePage>) => Promise<
    { page: { id: string } } | { error: string }
  >
}

async function loadPagesStarterDoor(): Promise<PagesStarterDoor | null> {
  const { loadModuleDoor } = await import('@/generated/module-registry.server')
  const loaded = await loadModuleDoor('pages-api')
  if (
    !loaded ||
    typeof loaded.findPageBySlug !== 'function' ||
    typeof loaded.listPages !== 'function' ||
    typeof loaded.savePage !== 'function'
  ) {
    return null
  }
  return loaded as PagesStarterDoor
}

export type BaseStarterEnsureResult = {
  action: BaseStarterPlan['action']
  reason: string
  wrotePage: boolean
  wroteMenu: boolean
}

export async function ensureBaseStarter(): Promise<BaseStarterEnsureResult> {
  const marker = await loadModuleSettingsDocument(BASE_STARTER_SETTINGS_ID)
  const alreadyApplied = !marker.isFallback && marker.document.applied === true
  if (alreadyApplied) {
    const plan = planBaseStarter({
      alreadyApplied: true,
      pageCount: 0,
      menuItemCount: 0,
      homeExists: false,
      rootIsSet: false,
    })
    return { action: plan.action, reason: plan.reason, wrotePage: false, wroteMenu: false }
  }

  const pages = await loadPagesStarterDoor()
  const menu = await loadNavMenu(DEFAULT_NAV_MENU_ID)
  const menuItemCount = menu.isFallback ? 0 : menu.document.items.length
  let pageCount = 0
  let homeId = ''
  if (pages) {
    const listed = await pages.listPages({ limit: 10, page: 1 })
    pageCount = listed.total
    const home = await pages.findPageBySlug(BASE_STARTER_PAGE_SLUG)
    homeId = home?.id ?? ''
  }

  const settings = await getSiteSettingsLive()
  const plan = planBaseStarter({
    alreadyApplied: false,
    pageCount,
    menuItemCount,
    homeExists: Boolean(homeId),
    rootIsSet: Boolean(settings.rootItem?.itemId),
  })

  if ((plan.writesPage || plan.writesMenu) && !pages) {
    throw new Error(
      'product:pages door is unavailable. Run npm run db:migrate, then the starter again.',
    )
  }

  let wrotePage = false
  let wroteMenu = false

  if (plan.writesPage || plan.writesMenu) {
    await ensureSiteSettingsDefaults()
    await ensureDefaultLayoutSeeded()
    await ensureGlobalPageChromeSeeded()
    await ensureSiteChromeSeeded()
  }

  if (plan.writesPage && pages) {
    const saved = await pages.savePage(baseStarterWelcomePage())
    if ('error' in saved) {
      throw new Error(`Could not create /${BASE_STARTER_PAGE_SLUG}: ${saved.error}`)
    }
    homeId = saved.page.id
    wrotePage = true
  }

  if (plan.writesMenu) {
    if (!homeId) {
      throw new Error(`Welcome page /${BASE_STARTER_PAGE_SLUG} is missing, so the menu was not written.`)
    }
    await ensureDefaultNavMenuSeeded()
    const item = createNavMenuItem(
      {
        id: BASE_STARTER_MENU_ITEM_ID,
        label: BASE_STARTER_MENU_LABEL,
        labels: { hu: 'Üdvözöljük' },
        linkType: 'page',
        pageId: homeId,
        accessTags: ['public'],
      },
      0,
    )
    const savedMenu = await saveNavMenuDocument(DEFAULT_NAV_MENU_ID, {
      version: 1,
      items: [item],
    })
    if ('error' in savedMenu) {
      throw new Error(savedMenu.error)
    }
    wroteMenu = true
    if (plan.setsRoot) {
      await setSiteRootItem({ menuId: DEFAULT_NAV_MENU_ID, itemId: item.id })
    }
  }

  if (plan.writesMarker) {
    await saveModuleSettingsDocument(BASE_STARTER_SETTINGS_ID, {
      applied: true,
      logoUrl: BASE_STARTER_LOGO_URL,
      pageSlug: BASE_STARTER_PAGE_SLUG,
    })
  }

  return { action: plan.action, reason: plan.reason, wrotePage, wroteMenu }
}
