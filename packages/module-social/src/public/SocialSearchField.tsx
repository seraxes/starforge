'use client'

import React from 'react'
import { useSearchParams } from 'next/navigation'

/** GET search field. Submits `q` to the feed. The current page query fills the box. */
export function SocialSearchField({
  action,
  placeholder,
}: {
  action: string
  placeholder: string
}) {
  const q = (useSearchParams().get('q') ?? '').trim().slice(0, 100)
  return (
    <form method="get" action={action} className="sf-social-search-form" role="search">
      <input
        key={q}
        className="sf-social-search-input"
        type="search"
        name="q"
        defaultValue={q}
        placeholder={placeholder}
        aria-label={placeholder}
        enterKeyHint="search"
      />
    </form>
  )
}
