import type { PageCategoryTab } from '../page-categories'

export type EntityTab = PageCategoryTab

export function tabHref(baseHref: string, tab: EntityTab): string {
  return tab === 'wall' ? baseHref : `${baseHref}?tab=${tab}`
}

export function tabClass(active: boolean): string {
  return active ? 'sf-social-entity-tab is-active' : 'sf-social-entity-tab'
}

/** Resolve `?tab=` for group/page surfaces. Invalid or Events-off calendar falls back. */
export function resolveEntityTab(
  raw: string | undefined,
  eventsEnabled: boolean,
  fallback: EntityTab,
  allowed?: readonly EntityTab[],
): EntityTab {
  const tab = (raw ?? '').trim()
  const set = allowed && allowed.length > 0 ? new Set(allowed) : null
  const permitted = (candidate: EntityTab) => !set || set.has(candidate)

  if (tab === 'members' && permitted('members')) return 'members'
  if (tab === 'about' && permitted('about')) return 'about'
  if (tab === 'wall' && permitted('wall')) return 'wall'
  if (tab === 'calendar' && eventsEnabled && permitted('calendar')) return 'calendar'
  if (set && set.has(fallback)) return fallback
  if (set) {
    for (const candidate of ['wall', 'about', 'members', 'calendar'] as const) {
      if (candidate === 'calendar' && !eventsEnabled) continue
      if (set.has(candidate)) return candidate
    }
  }
  return fallback
}
