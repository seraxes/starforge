import Link from 'next/link'
import React from 'react'

/** Older-page control matching the home feed cursor link. */
export function FeedOlderLink({ href, label }: { href: string; label: string }) {
  return (
    <p className="sf-social-feed-empty">
      <Link className="sf-social-cta" href={href}>
        {label}
      </Link>
    </p>
  )
}
