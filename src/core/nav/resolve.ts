import type { NavItem, SiteSettingsData } from '@/core/settings/defaults'
import { DEFAULT_PRIMARY_NAV } from '@/core/settings/defaults'
import { normalizeHref, type RawNavRow, resolveNavItems } from '@/core/settings/nav'

import { getPageReads } from '@/core/content/page-reads'
import { buildNavItemKey } from '@/core/i18n/content-locale-keys'
import {
  loadContentLocaleCatalog,
  pickFromContentCatalog,
  type ContentLocaleCatalog,
} from '@/core/i18n/content-locales/store'
import { pickLocaleText } from '@/core/i18n/locale-text'
import { getLocaleTextContext } from '@/core/i18n/locale-text.server'

import { flattenNavItemsInOrder, nestResolvedNavItems } from './document'
import { publicModuleNavHref } from './layout-view'
import { resolveModuleNavHref } from './module-views'
import { navItemCanBeRoot } from './root-target'
import { DEFAULT_NAV_MENU_ID, getCachedNavMenu } from './store'
import type { NavMenuItem } from './types'
import type { SiteRootPointer } from '@/core/settings/defaults'

export type ResolvedNavItem = NavItem & {
  id?: string
  cssClass?: string
  browserTitle?: string
  pageHeading?: string
  accessTags?: string[]
  accessLevel?: string
  pageId?: string | number | null
  moduleId?: string | null
  moduleViewKey?: string | null
  linkType?: NavMenuItem['linkType']
  children?: ResolvedNavItem[]
}

function pageBindKey(id: string | number): string {
  return String(id)
}

/**
 * Resolve page binds → slugs via PageReadsPort published summaries.
 * Unpublished page links stay unresolved (no href) — public nav is published-only.
 * A numeric id is a Payload id still sitting in the nav cache (or an unread
 * menu). The pages pack maps it through payload_legacy_id.
 */
async function resolvePageSlugMap(
  pageIds: Array<string | number>,
): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (pageIds.length === 0) return map
  const wanted = new Set(pageIds.map(pageBindKey))
  try {
    const docs = await getPageReads().listPublishedSummaries()
    for (const doc of docs) {
      const key = pageBindKey(doc.id)
      if (wanted.has(key) && doc.slug.trim()) map.set(key, doc.slug.trim())
    }
  } catch {
    // Content manager unavailable
  }

  const missingNumeric = [...wanted].filter((id) => !map.has(id) && /^\d+$/.test(id))
  if (missingNumeric.length === 0) return map
  try {
    const { loadPagesPackDoor } = await import('@/core/content/pages-pack-door')
    const door = await loadPagesPackDoor()
    if (!door) return map
    for (const id of missingNumeric) {
      const found = await door.findNavPageByLegacyId(Number(id))
      if (found?.slug.trim()) map.set(id, found.slug.trim())
    }
  } catch {
    // Pages pack unavailable
  }
  return map
}

function localized(
  key: string,
  map: Record<string, string> | undefined,
  scalar: string | null | undefined,
  locale: string,
  defaultLocale: string,
  fallbackEnabled: boolean,
  currentCatalog: ContentLocaleCatalog,
  defaultCatalog: ContentLocaleCatalog,
): string {
  const fromFile = pickFromContentCatalog(currentCatalog, key)
  if (fromFile) return fromFile
  if (fallbackEnabled && locale !== defaultLocale) {
    const fromDefault = pickFromContentCatalog(defaultCatalog, key)
    if (fromDefault) return fromDefault
  }
  return pickLocaleText(map, scalar ?? '', locale, defaultLocale, fallbackEnabled)
}

function itemToResolved(
  menuId: string,
  item: NavMenuItem,
  slugById: Map<string, string>,
  moduleHref: string | null,
  locale: string,
  defaultLocale: string,
  fallbackEnabled: boolean,
  currentCatalog: ContentLocaleCatalog,
  defaultCatalog: ContentLocaleCatalog,
  root: SiteRootPointer | null,
): ResolvedNavItem | null {
  const label = localized(
    buildNavItemKey({ menuId, itemId: item.id, field: 'label' }),
    item.labels,
    item.label,
    locale,
    defaultLocale,
    fallbackEnabled,
    currentCatalog,
    defaultCatalog,
  )
  if (!label) return null

  let href = ''
  if (item.linkType === 'admin') {
    href = '/admin'
  } else if (item.linkType === 'page') {
    if (item.pageId == null || item.pageId === '') return null
    const slug = slugById.get(String(item.pageId))
    if (!slug) return null
    href = normalizeHref(slug)
  } else if (item.linkType === 'module') {
    const publicHref = publicModuleNavHref(moduleHref)
    if (!publicHref) return null
    href = normalizeHref(publicHref)
    if (!href) return null
  } else {
    href = normalizeHref(item.url ?? '')
    if (!href) return null
  }

  if (
    root &&
    root.menuId === menuId &&
    root.itemId === item.id &&
    navItemCanBeRoot(item) &&
    href.startsWith('/')
  ) {
    href = '/'
  }

  const resolved: ResolvedNavItem = { label, href, id: item.id, linkType: item.linkType }
  if (item.cssClass) resolved.cssClass = item.cssClass
  const browserTitle = localized(
    buildNavItemKey({ menuId, itemId: item.id, field: 'browserTitle' }),
    item.browserTitles,
    item.browserTitle,
    locale,
    defaultLocale,
    fallbackEnabled,
    currentCatalog,
    defaultCatalog,
  )
  const pageHeading = localized(
    buildNavItemKey({ menuId, itemId: item.id, field: 'pageHeading' }),
    item.pageHeadings,
    item.pageHeading,
    locale,
    defaultLocale,
    fallbackEnabled,
    currentCatalog,
    defaultCatalog,
  )
  if (browserTitle) resolved.browserTitle = browserTitle
  if (pageHeading) resolved.pageHeading = pageHeading
  if (item.accessTags?.length) {
    resolved.accessTags = [...item.accessTags]
    // Legacy single field for older consumers / layout slot parity helpers.
    resolved.accessLevel = item.accessTags[0]
  }
  if (item.linkType === 'page' && item.pageId != null) resolved.pageId = item.pageId
  if (item.linkType === 'module') {
    resolved.moduleId = item.moduleId ?? null
    resolved.moduleViewKey = item.moduleViewKey ?? null
  }
  return resolved
}

export type ResolveNavMenuOptions = {
  /**
   * When false, a missing or empty menu returns `[]` instead of the site
   * primary menu or `DEFAULT_PRIMARY_NAV`. The public Menu particle keeps
   * the default (true). The account dropdown turns it off so an empty
   * account menu does not render the site nav.
   */
  fallbackToPrimary?: boolean
}

/**
 * Resolve a navigation set to public `{ label, href, … }` items.
 * Pass `settings` so module links can honor Modules on/off (avoids circular
 * import with getSiteSettings). Module items are skipped when settings is
 * omitted, the module is off, or the view key is unknown.
 */
export async function resolveNavMenuItems(
  menuId: string | null | undefined,
  settings?: SiteSettingsData | null,
  options?: ResolveNavMenuOptions,
): Promise<ResolvedNavItem[]> {
  const fallbackToPrimary = options?.fallbackToPrimary !== false
  const id = (menuId || DEFAULT_NAV_MENU_ID).trim() || DEFAULT_NAV_MENU_ID
  const loaded = await getCachedNavMenu(id)

  if (loaded.isFallback && loaded.document.items.length === 0) {
    if (!fallbackToPrimary) return []
    if (id !== DEFAULT_NAV_MENU_ID) {
      return resolveNavMenuItems(DEFAULT_NAV_MENU_ID, settings, options)
    }
    return DEFAULT_PRIMARY_NAV.map((i) => ({ ...i }))
  }

  const ordered = flattenNavItemsInOrder(loaded.document.items)
  const pageIds = ordered
    .filter((i) => i.linkType === 'page' && i.pageId != null && i.pageId !== '')
    .map((i) => i.pageId as string | number)
  const [slugById, localeCtx] = await Promise.all([
    resolvePageSlugMap(pageIds),
    getLocaleTextContext(),
  ])
  const [currentCatalog, defaultCatalog] = await Promise.all([
    loadContentLocaleCatalog(localeCtx.locale),
    localeCtx.locale === localeCtx.defaultLocale
      ? Promise.resolve({} as ContentLocaleCatalog)
      : loadContentLocaleCatalog(localeCtx.defaultLocale),
  ])
  const defaultCatalogResolved =
    localeCtx.locale === localeCtx.defaultLocale ? currentCatalog : defaultCatalog

  const flat: Array<{ parentId: string | null; resolved: ResolvedNavItem }> = []
  for (const item of ordered) {
    const moduleHref =
      item.linkType === 'module' && settings
        ? resolveModuleNavHref(settings, item.moduleId, item.moduleViewKey)
        : null
    const resolved = itemToResolved(
      id,
      item,
      slugById,
      moduleHref,
      localeCtx.locale,
      localeCtx.defaultLocale,
      localeCtx.fallbackEnabled,
      currentCatalog,
      defaultCatalogResolved,
      settings?.rootItem ?? null,
    )
    if (resolved) {
      flat.push({
        parentId:
          item.parentId && ordered.some((row) => row.id === item.parentId)
            ? item.parentId
            : null,
        resolved,
      })
    }
  }

  const out = nestResolvedNavItems(flat)
  if (!fallbackToPrimary) return out
  return out.length > 0 ? out : DEFAULT_PRIMARY_NAV.map((i) => ({ ...i }))
}

/** Find overrides for the current public path (browser title / page heading). */
export function findNavOverridesForPath(
  items: ResolvedNavItem[],
  pathname: string,
): { browserTitle?: string; pageHeading?: string } | null {
  const path = pathname.split('?')[0]?.split('#')[0] || '/'
  let best: { score: number; browserTitle?: string; pageHeading?: string } | null =
    null

  const walk = (list: ResolvedNavItem[]) => {
    for (const item of list) {
      const target = normalizeHref(item.href).split('?')[0]?.split('#')[0] || '/'
      if (target === path || (target !== '/' && path.startsWith(`${target}/`))) {
        if (item.browserTitle || item.pageHeading) {
          const score = target.length
          if (!best || score > best.score) {
            best = {
              score,
              ...(item.browserTitle ? { browserTitle: item.browserTitle } : {}),
              ...(item.pageHeading ? { pageHeading: item.pageHeading } : {}),
            }
          }
        }
      }
      if (item.children?.length) walk(item.children)
    }
  }
  walk(items)

  if (!best) return null
  const match: { score: number; browserTitle?: string; pageHeading?: string } = best
  return {
    ...(match.browserTitle ? { browserTitle: match.browserTitle } : {}),
    ...(match.pageHeading ? { pageHeading: match.pageHeading } : {}),
  }
}

/** Bridge: resolve legacy Payload primaryNav rows when no menu id is set. */
export function resolveLegacyPrimaryNav(
  raw: RawNavRow[] | null | undefined,
): NavItem[] {
  return resolveNavItems(raw)
}
