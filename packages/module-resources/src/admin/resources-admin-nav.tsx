import React from 'react'
import Link from 'next/link'

type Active = 'types' | 'items' | 'depots'

const TABS: Array<{ key: Active; href: string; label: string }> = [
  { key: 'types', href: '/admin/resources/types', label: 'Types' },
  { key: 'items', href: '/admin/resources/items', label: 'Items' },
  { key: 'depots', href: '/admin/resources/depots', label: 'Depots' },
]

/** Shared Resources admin tabs. */
export function ResourcesAdminNav({ active }: { active: Active }) {
  return (
    <nav className="gantry-layouts-nav" aria-label="Resources">
      <div className="gantry-layouts-nav-tabs">
        {TABS.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            className={
              tab.key === active
                ? 'gantry-layouts-nav-tab is-active'
                : 'gantry-layouts-nav-tab'
            }
          >
            {tab.label}
          </Link>
        ))}
      </div>
    </nav>
  )
}
