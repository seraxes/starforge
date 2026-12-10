import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import React from 'react'

import type { PageCategoryTab } from '../page-categories'

export type EntityTab = PageCategoryTab

function tabHref(baseHref: string, tab: EntityTab): string {
  return tab === 'wall' ? baseHref : `${baseHref}?tab=${tab}`
}

function tabClass(active: boolean): string {
  return active ? 'sf-social-entity-tab is-active' : 'sf-social-entity-tab'
}

const TAB_LABEL_KEY: Record<EntityTab, 'tabWall' | 'tabMembers' | 'tabAbout' | 'tabCalendar'> = {
  wall: 'tabWall',
  members: 'tabMembers',
  about: 'tabAbout',
  calendar: 'tabCalendar',
}

/**
 * Wall / Members / About / Calendar.
 * `tabs` is the snapshotted set (page publish). Calendar still omits when Events is off.
 */
export async function SocialEntityTabs({
  baseHref,
  active,
  showCalendar,
  tabs,
}: {
  baseHref: string
  active: EntityTab
  showCalendar: boolean
  /** When omitted, all four tabs (legacy group / grandfathered pages). */
  tabs?: readonly EntityTab[]
}) {
  const t = await getTranslations('product:social')
  const allowed = tabs && tabs.length > 0 ? tabs : (['wall', 'members', 'about', 'calendar'] as const)
  const visible = allowed.filter((tab) => tab !== 'calendar' || showCalendar)

  return (
    <nav className="sf-social-entity-tabs" aria-label={t('entityTabsAriaLabel')}>
      {visible.map((tab) => (
        <Link
          key={tab}
          className={tabClass(active === tab)}
          href={tabHref(baseHref, tab)}
          aria-current={active === tab ? 'page' : undefined}
        >
          {t(TAB_LABEL_KEY[tab])}
        </Link>
      ))}
    </nav>
  )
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
