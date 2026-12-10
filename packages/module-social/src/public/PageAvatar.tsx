'use client'

import React from 'react'

import {
  DEFAULT_IMAGE_FRAME,
  FramedImage,
  normalizeImageFrame,
  type ImageFrame,
} from '@/modules/media/api'

/**
 * Round page avatar. No letter / profile-photo fallback — missing media
 * renders nothing (no empty circle).
 */
export function PageAvatar({
  mediaId,
  frame,
  size = 72,
  className,
  alt = '',
}: {
  mediaId?: string | null
  frame?: ImageFrame | null
  size?: number
  className?: string
  alt?: string
}) {
  const id = (mediaId ?? '').trim()
  if (!id) return null
  const src = `/api/media/${encodeURIComponent(id)}`
  const classes = ['sf-social-page-avatar', className].filter(Boolean).join(' ')
  return (
    <span
      className={classes}
      style={{
        width: size,
        height: size,
        ['--sf-social-page-avatar-size' as string]: `${size}px`,
      }}
    >
      <FramedImage
        src={src}
        frame={normalizeImageFrame(frame ?? DEFAULT_IMAGE_FRAME)}
        shape="circle"
        alt={alt}
        className="sf-social-page-avatar-frame"
      />
    </span>
  )
}
