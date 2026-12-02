'use client'

import React, { useEffect, useState } from 'react'

export type SocialMemberMenuItem = {
  id: string
  label: string
  href: string
}

const DEFAULT_ITEMS: SocialMemberMenuItem[] = [
  { id: 'stream', label: 'Stream', href: '#sf-member-stream' },
  { id: 'intro', label: 'Personal info', href: '#sf-member-intro' },
  { id: 'friends', label: 'Friends', href: '#sf-member-friends' },
  { id: 'albums', label: 'Albums', href: '#sf-member-albums' },
]

function hashIsCurrent(hash: string, href: string): boolean {
  const target = href.replace(/^#/, '')
  if (!hash || hash === '#') {
    return target === 'sf-member-stream'
  }
  const current = hash.replace(/^#/, '')
  return current === target
}

/**
 * Anchor menu on the bottom edge of the member header.
 * Empty hash means Stream is current. Albums scrolls to `#sf-member-albums`.
 */
export function SocialMemberHeaderMenu({
  items = DEFAULT_ITEMS,
}: {
  items?: SocialMemberMenuItem[]
}) {
  const [hash, setHash] = useState('')

  useEffect(() => {
    const sync = () => setHash(window.location.hash)
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  return (
    <nav className="sf-social-header-menu" aria-label="Member sections">
      <ul className="sf-social-header-menu-list">
        {items.map((item) => {
          const current = hashIsCurrent(hash, item.href)
          return (
            <li key={item.id}>
              <a
                href={item.href}
                className={
                  current
                    ? 'sf-social-header-menu-link is-active'
                    : 'sf-social-header-menu-link'
                }
                aria-current={current ? 'true' : undefined}
              >
                {item.label}
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
