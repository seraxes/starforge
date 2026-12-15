import { getTranslations } from 'next-intl/server'
import React, { Suspense } from 'react'

import { EntityTabsNav, SocialEntityTabsNav } from './SocialEntityTabsNav'
import type { EntityTab } from './entity-tab'

export type { EntityTab } from './entity-tab'
export { resolveEntityTab } from './entity-tab'

const TAB_LABEL_KEY: Record<EntityTab, 'tabWall' | 'tabMembers' | 'tabAbout' | 'tabCalendar'> = {
  wall: 'tabWall',
  members: 'tabMembers',
  about: 'tabAbout',
  calendar: 'tabCalendar',
}

/**
 * Wall / Members / About / Calendar.
 * `tabs` is the snapshotted set (page publish). Calendar still omits when Events is off.
 * The active tab follows `?tab=` in the browser so a layout particle stays in sync.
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
  const labels: Partial<Record<EntityTab, string>> = {}
  for (const tab of visible) {
    labels[tab] = t(TAB_LABEL_KEY[tab])
  }
  const ariaLabel = t('entityTabsAriaLabel')
  const navProps = {
    baseHref,
    active,
    tabs: visible,
    labels,
    ariaLabel,
  }

  return (
    <Suspense fallback={<EntityTabsNav {...navProps} />}>
      <SocialEntityTabsNav {...navProps} showCalendar={showCalendar} />
    </Suspense>
  )
}
