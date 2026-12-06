'use client'

import Link from 'next/link'
import React from 'react'

import { withLocalePrefix } from '@/core/i18n/path'

import { memberFeedHref } from '../posts'
import type { StoryTagChip } from '../stories'

/**
 * Name chips at frame fractions. Shared by the create stage and StoryScreen.
 * Viewer chips link to the member feed; editor pins stay draggable buttons.
 */
export function StoryTagsPaint({
  tags,
  locale,
  selectedUserId,
  onSelect,
  onPointerDown,
}: {
  tags: readonly StoryTagChip[]
  locale?: string
  selectedUserId?: string | null
  onSelect?: (userId: string) => void
  onPointerDown?: (
    event: React.PointerEvent<HTMLSpanElement>,
    userId: string,
  ) => void
}) {
  if (!tags.length) return null
  return (
    <div
      className="sf-social-story-tags"
      aria-hidden={onSelect ? undefined : true}
    >
      {tags.map((tag) => {
        const selected = selectedUserId === tag.userId
        const className = selected
          ? 'sf-social-story-tag is-selected'
          : 'sf-social-story-tag'
        const label = tag.handle ? `@${tag.handle}` : tag.userId
        const style = { left: `${tag.x * 100}%`, top: `${tag.y * 100}%` }

        if (onSelect || onPointerDown) {
          return (
            <span
              key={tag.userId}
              role="button"
              tabIndex={0}
              className={className}
              style={style}
              onClick={(event) => {
                event.stopPropagation()
                onSelect?.(tag.userId)
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                onSelect?.(tag.userId)
              }}
              onPointerDown={(event) => onPointerDown?.(event, tag.userId)}
            >
              {label}
            </span>
          )
        }

        const href = withLocalePrefix(memberFeedHref(tag.handle), locale ?? 'en')
        return (
          <Link
            key={tag.userId}
            href={href}
            className={className}
            style={style}
            onClick={(event) => event.stopPropagation()}
          >
            {label}
          </Link>
        )
      })}
    </div>
  )
}
