'use client'

import Link from 'next/link'
import React, { useState } from 'react'

export type SocialEntityCard = {
  key: string
  href: string
  title: string
  imageSrc: string | null
  avatarSrc: string | null
  avatarLabel: string
}

/**
 * Page / group particle row: optional full-width cover with avatar overlapping
 * the lower-left corner (like the entity header), title starting to the right
 * of the avatar. Without cover: avatar + title on one vertically centered row.
 */
export function SocialEntityCards({
  items,
  showImages,
  emptyMessage,
  className,
  initialVisible,
  showMoreLabel = 'Show more',
}: {
  items: SocialEntityCard[]
  showImages: boolean
  emptyMessage: string
  className: string
  /** When set and below item count, hide the rest behind Show more. */
  initialVisible?: number
  showMoreLabel?: string
}) {
  const [expanded, setExpanded] = useState(false)

  if (items.length === 0) {
    return <p className="layout-muted">{emptyMessage}</p>
  }

  const previewCap =
    typeof initialVisible === 'number' && Number.isFinite(initialVisible) && initialVisible > 0
      ? Math.floor(initialVisible)
      : items.length
  const canShowMore = !expanded && items.length > previewCap
  const visible = canShowMore ? items.slice(0, previewCap) : items

  return (
    <>
      <ul className={`${className}-list sf-social-entity-list`}>
        {visible.map((item) => {
          const initial = item.avatarLabel.trim().slice(0, 1).toUpperCase() || '?'
          const cardClass = showImages
            ? `${className}-item sf-social-entity-item sf-social-entity-card has-cover`
            : `${className}-item sf-social-entity-item sf-social-entity-card no-cover`
          return (
            <li key={item.key} className={cardClass}>
              {showImages ? (
                <Link
                  href={item.href}
                  className={`${className}-cover-link sf-social-entity-cover-link`}
                  tabIndex={-1}
                  aria-hidden
                >
                  {item.imageSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element -- Media ids are runtime URLs
                    <img
                      src={item.imageSrc}
                      alt=""
                      className="sf-social-entity-cover"
                    />
                  ) : (
                    <span className="sf-social-entity-cover sf-social-entity-cover-empty" />
                  )}
                </Link>
              ) : null}
              <div className="sf-social-entity-body">
                <Link
                  href={item.href}
                  className={`${className}-avatar-link sf-social-entity-avatar-link`}
                  tabIndex={-1}
                  aria-hidden
                >
                  {item.avatarSrc ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.avatarSrc}
                      alt=""
                      className="sf-social-entity-avatar"
                      width={40}
                      height={40}
                    />
                  ) : (
                    <span className="sf-social-entity-avatar sf-social-entity-avatar-empty">
                      {initial}
                    </span>
                  )}
                </Link>
                <Link
                  href={item.href}
                  className={`${className}-name sf-social-entity-title`}
                >
                  {item.title}
                </Link>
              </div>
            </li>
          )
        })}
      </ul>
      {canShowMore ? (
        <button
          type="button"
          className={`${className}-show-more sf-public-btn sf-public-btn-ghost`}
          onClick={() => setExpanded(true)}
        >
          {showMoreLabel}
        </button>
      ) : null}
    </>
  )
}
