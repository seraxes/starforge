import React from 'react'
import Link from 'next/link'

type Active = 'home' | 'leaving'

const TABS: Array<{ key: Active; href: string; label: string }> = [
  { key: 'home', href: '/admin/company', label: 'Company home' },
  { key: 'leaving', href: '/admin/company/leaving', label: 'Leaving' },
]

/** Shared Company home / Leaving tabs. Both pages store nothing. */
export function CompanyAdminNav({ active }: { active: Active }) {
  return (
    <nav className="gantry-layouts-nav" aria-label="Company">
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
