import React from 'react'
import Link from 'next/link'

type Active = 'inbox' | 'delay' | 'kinds'

const TABS: Array<{ key: Active; href: string; label: string }> = [
  { key: 'inbox', href: '/admin/support', label: 'Inbox' },
  { key: 'delay', href: '/admin/support/delay', label: 'Delay desk' },
  { key: 'kinds', href: '/admin/support/kinds', label: 'Kinds' },
]

/** Shared Support admin tabs. */
export function SupportAdminNav({ active }: { active: Active }) {
  return (
    <nav className="gantry-layouts-nav" aria-label="Support">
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
