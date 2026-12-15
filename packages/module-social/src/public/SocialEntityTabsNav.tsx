'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import React from 'react'

import { resolveEntityTab, tabClass, tabHref, type EntityTab } from './entity-tab'

const TAB_ORDER: readonly EntityTab[] = ['wall', 'members', 'about', 'calendar']

export function EntityTabsNav({
  baseHref,
  active,
  tabs,
  labels,
  ariaLabel,
}: {
  baseHref: string
  active: EntityTab
  tabs: readonly EntityTab[]
  labels: Partial<Record<EntityTab, string>>
  ariaLabel: string
}) {
  return (
    <nav className="sf-social-entity-tabs" aria-label={ariaLabel}>
      {tabs.map((tab) => (
        <Link
          key={tab}
          className={tabClass(active === tab)}
          href={tabHref(baseHref, tab)}
          aria-current={active === tab ? 'page' : undefined}
        >
          {labels[tab] ?? tab}
        </Link>
      ))}
    </nav>
  )
}

/**
 * Highlights the tab from `?tab=`. Layout particles do not receive searchParams,
 * so the query is read here. `active` is the fallback when the query is empty
 * or not allowed.
 */
export function SocialEntityTabsNav({
  baseHref,
  active,
  showCalendar,
  tabs,
  labels,
  ariaLabel,
}: {
  baseHref: string
  active: EntityTab
  showCalendar: boolean
  tabs: readonly EntityTab[]
  labels: Partial<Record<EntityTab, string>>
  ariaLabel: string
}) {
  const raw = useSearchParams().get('tab') ?? undefined
  const resolved = resolveEntityTab(raw, showCalendar, active, tabs)
  const visible = tabs.filter((tab) => TAB_ORDER.includes(tab))
  return (
    <EntityTabsNav
      baseHref={baseHref}
      active={resolved}
      tabs={visible}
      labels={labels}
      ariaLabel={ariaLabel}
    />
  )
}
