'use client'

import dynamic from 'next/dynamic'
import React from 'react'

import type { StorySticker } from '../stories'

const DotLottieReact = dynamic(
  () => import('@lottiefiles/dotlottie-react').then((mod) => mod.DotLottieReact),
  { ssr: false },
)

function stickerSrc(mediaId: string): string {
  return `/api/media/${encodeURIComponent(mediaId)}`
}

/**
 * Lottie stickers at frame fractions. Shared by the create stage and
 * StoryScreen. The player loads the Media file; it does not call LottieFiles.
 */
export function StoryStickersPaint({
  stickers,
  selectedId,
  onSelect,
  onPointerDown,
}: {
  stickers: readonly StorySticker[]
  selectedId?: string | null
  onSelect?: (id: string) => void
  onPointerDown?: (event: React.PointerEvent<HTMLButtonElement>, id: string) => void
}) {
  if (!stickers.length) return null
  const interactive = Boolean(onSelect || onPointerDown)
  return (
    <div className="sf-social-story-stickers" aria-hidden={interactive ? undefined : true}>
      {stickers.map((sticker) => {
        const className = [
          'sf-social-story-sticker',
          `sf-social-story-sticker--${sticker.size}`,
          selectedId === sticker.id ? 'is-selected' : '',
        ]
          .filter(Boolean)
          .join(' ')
        const style = { left: `${sticker.x * 100}%`, top: `${sticker.y * 100}%` }
        const player = (
          <DotLottieReact
            src={stickerSrc(sticker.mediaId)}
            loop
            autoplay
            style={{ width: '100%', height: '100%' }}
          />
        )
        if (!interactive) {
          return (
            <span key={sticker.id} className={className} style={style}>
              {player}
            </span>
          )
        }
        return (
          <button
            key={sticker.id}
            type="button"
            className={className}
            style={style}
            onClick={(event) => {
              event.stopPropagation()
              onSelect?.(sticker.id)
            }}
            onPointerDown={(event) => onPointerDown?.(event, sticker.id)}
          >
            {player}
          </button>
        )
      })}
    </div>
  )
}
