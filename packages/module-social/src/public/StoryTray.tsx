import Link from 'next/link'
import React from 'react'

import { withLocalePrefix } from '@/core/i18n/path'

import type { StoryCreateCard, StoryTrayStyle } from '../pack-settings'
import type { StoryEffect, StorySticker, StoryTagChip, StoryTextLayer } from '../stories'

export type StoryTrayBubble = {
  /** Stable key — author id when grouped, else story id. */
  key: string
  storyId: string
  mediaId: string
  label: string
  seen: boolean
  /** Fallback href when the tray is not interactive. */
  href: string
  /** Author or Social staff may remove this story from the row. */
  deletable?: boolean
  /** `image/*` or `video/*` from the story row. Video cannot use an img tag. */
  mimeType?: string | null
  /** Text overlays painted over the media in StoryScreen. */
  layers?: StoryTextLayer[]
  /** CSS filter preset on the media element only. */
  effect?: StoryEffect | null
  /** User tag chips painted beside text layers. */
  tags?: StoryTagChip[]
  /** Author AI disclosure chip on the viewer chrome. */
  aiLabeled?: boolean
  /** Lottie stickers painted over the media. */
  stickers?: StorySticker[]
  /** Member who posted the story. Mute in the viewer menu uses this. */
  authorUserId?: string
}

export type StoryTrayCreate = {
  label: string
  mode: StoryCreateCard
  /** Member profile image. Used when `mode` is `avatar`. Never a story still. */
  avatarSrc?: string | null
  /** Fallback href when the tray is not interactive. */
  href?: string
}

export function StoryMedia({
  mediaId,
  mimeType,
  className,
}: {
  mediaId: string
  mimeType?: string | null
  className: string
}) {
  const src = `/api/media/${encodeURIComponent(mediaId)}`
  if (mimeType?.startsWith('video/')) {
    return (
      <video
        src={src}
        className={className}
        muted
        playsInline
        preload="metadata"
      />
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
    <img src={src} alt="" className={className} />
  )
}

function StoryCreatePlus() {
  return (
    <span className="sf-social-story-create-plus" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="22" height="22" focusable="false">
        <path
          d="M12 5v14M5 12h14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
    </span>
  )
}

function StoryCreateCardControl({
  create,
  onCreate,
}: {
  create: StoryTrayCreate
  onCreate?: () => void
}) {
  const avatar = create.mode === 'avatar'
  const className = avatar ? 'sf-social-story-create is-avatar' : 'sf-social-story-create is-plus'
  const media = avatar && create.avatarSrc ? (
    // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
    <img src={create.avatarSrc} alt="" className="sf-social-story-create-avatar" />
  ) : null
  const label = <span className="sf-social-story-create-label">{create.label}</span>

  if (onCreate) {
    return (
      <li className="sf-social-story-tray-item">
        <div className={className}>
          {media ? (
            <button
              type="button"
              className="sf-social-story-create-block"
              onClick={onCreate}
              aria-label={create.label}
            >
              {media}
            </button>
          ) : null}
          <button
            type="button"
            className="sf-social-story-create-plus-hit"
            onClick={onCreate}
            aria-label={create.label}
          >
            <StoryCreatePlus />
          </button>
          <span className="sf-social-story-create-label" aria-hidden="true">
            {create.label}
          </span>
        </div>
      </li>
    )
  }

  const href = create.href || '#new-story'
  return (
    <li className="sf-social-story-tray-item">
      <Link href={href} className={className}>
        {media}
        <StoryCreatePlus />
        {label}
      </Link>
    </li>
  )
}

/**
 * Horizontal story covers. `panels` (default) are tall cards; `circles` are
 * round thumbs. An optional create card leads the row.
 */
export function StoryTray({
  items,
  emptyMessage,
  ariaLabel = 'Stories',
  style = 'panels',
  create,
  onCreate,
  onOpenStory,
}: {
  items: StoryTrayBubble[]
  emptyMessage?: string
  ariaLabel?: string
  style?: StoryTrayStyle
  create?: StoryTrayCreate | null
  onCreate?: () => void
  onOpenStory?: (item: StoryTrayBubble) => void
}) {
  if (items.length === 0 && !create) {
    return emptyMessage ? (
      <p className="sf-social-story-tray-empty layout-muted">{emptyMessage}</p>
    ) : null
  }

  const trayClass =
    style === 'circles' ? 'sf-social-story-tray is-circles' : 'sf-social-story-tray is-panels'

  return (
    <>
      <ul className={trayClass} aria-label={ariaLabel}>
        {create ? (
          <StoryCreateCardControl create={create} onCreate={onCreate} />
        ) : null}
        {items.map((item) => (
          <li key={item.key} className="sf-social-story-tray-item">
            {onOpenStory ? (
              <button
                type="button"
                className={
                  item.seen
                    ? 'sf-social-story-bubble is-seen'
                    : 'sf-social-story-bubble is-unseen'
                }
                onClick={() => onOpenStory(item)}
              >
                <StoryMedia
                  mediaId={item.mediaId}
                  mimeType={item.mimeType}
                  className="sf-social-story-bubble-img"
                />
                <span className="sf-social-story-bubble-label">{item.label}</span>
              </button>
            ) : (
              <Link
                href={item.href}
                className={
                  item.seen
                    ? 'sf-social-story-bubble is-seen'
                    : 'sf-social-story-bubble is-unseen'
                }
              >
                <StoryMedia
                  mediaId={item.mediaId}
                  mimeType={item.mimeType}
                  className="sf-social-story-bubble-img"
                />
                <span className="sf-social-story-bubble-label">{item.label}</span>
              </Link>
            )}
          </li>
        ))}
      </ul>
      {items.length === 0 && emptyMessage ? (
        <p className="sf-social-story-tray-empty layout-muted">{emptyMessage}</p>
      ) : null}
    </>
  )
}

/** Permalink into the Stories surface (viewer opens there). */
export function storiesSurfaceHref(locale: string): string {
  return withLocalePrefix('/feed/stories', locale)
}
