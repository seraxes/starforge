import React from 'react'

import type { PageCategoryIconKey } from '../page-categories'

/**
 * Stroke category glyph. Paths live as CSS masks in `social.css`
 * (no icon library / Font Awesome).
 */
export function SocialCategoryIcon({
  icon,
  className,
}: {
  icon: PageCategoryIconKey
  className?: string
}) {
  const classes = [
    'sf-social-category-icon',
    `sf-social-category-icon--${icon}`,
    className,
  ]
    .filter(Boolean)
    .join(' ')
  return <span className={classes} aria-hidden="true" />
}
