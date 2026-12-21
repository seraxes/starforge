'use client'

import React from 'react'

import { mediaVideoPlaybackSrc, mediaVideoPosterSrc } from '@/core/media/library-files'

type Props = {
  src?: string
  poster?: string
  title?: string
  /** When set, playback and poster stay on the gated `/api/media/{id}` route. */
  mediaId?: string
}

/**
 * Native Media player. Admin lightbox and public binds play `/api/media/{id}`
 * so Range seek stays on the gated serve route. A `mediaId` wins over `src`,
 * so a stored private object URL is never used as the player source.
 */
export function MediaVideoPlayer({ src, poster, title, mediaId }: Props) {
  const id = (mediaId || '').trim()
  const playSrc = id ? mediaVideoPlaybackSrc(id) : (src || '').trim()
  if (!playSrc) return null
  const playPoster = (poster || '').trim() || (id ? mediaVideoPosterSrc(id) : '')
  return (
    <video
      className="sf-media-video-player"
      src={playSrc}
      poster={playPoster || undefined}
      controls
      playsInline
      preload="metadata"
      title={title}
      data-media-id={id || undefined}
    />
  )
}
