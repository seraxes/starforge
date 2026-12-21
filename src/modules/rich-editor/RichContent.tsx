import React from 'react'

import { MediaVideoPlayer } from '@/modules/media/api'

import { sanitizeRichHtml } from './sanitize'
import { richMediaVideoBind, videoEmbedSrc, type VideoProvider } from './nodes/video'

type Props = {
  html: string | null | undefined
  className?: string
}

type Segment =
  | { kind: 'html'; html: string }
  | { kind: 'embed'; provider: 'youtube' | 'vimeo'; videoId: string }
  | { kind: 'media'; mediaId: string; src: string; poster: string }

const VIDEO_SPLIT =
  /<div\b[^>]*\bdata-sf=["']video["'][^>]*(?:\/>|>\s*<\/div>)/gi

function parseSegments(safe: string): Segment[] {
  const segments: Segment[] = []
  let last = 0
  let sawVideo = false
  const re = new RegExp(VIDEO_SPLIT.source, 'gi')
  let match: RegExpExecArray | null
  while ((match = re.exec(safe))) {
    sawVideo = true
    if (match.index > last) {
      segments.push({ kind: 'html', html: safe.slice(last, match.index) })
    }
    const tag = match[0]
    const provider = (/data-provider=["']([^"']+)["']/i.exec(tag)?.[1] ||
      'youtube') as VideoProvider
    const videoId = /data-id=["']([^"']+)["']/i.exec(tag)?.[1] || ''
    const src = /data-src=["']([^"']+)["']/i.exec(tag)?.[1] || ''
    const mediaId = /data-media-id=["']([^"']+)["']/i.exec(tag)?.[1] || ''

    if (provider === 'media') {
      const bind = richMediaVideoBind(mediaId, src)
      if (bind) {
        segments.push({
          kind: 'media',
          mediaId: bind.mediaId,
          src: bind.src,
          poster: bind.poster,
        })
      }
    } else if ((provider === 'youtube' || provider === 'vimeo') && videoId) {
      segments.push({ kind: 'embed', provider, videoId })
    } else {
      segments.push({ kind: 'html', html: tag })
    }
    last = match.index + tag.length
  }
  if (last < safe.length) {
    segments.push({ kind: 'html', html: safe.slice(last) })
  }
  if (segments.length > 0) return segments
  if (sawVideo) return []
  return [{ kind: 'html', html: safe }]
}

/**
 * Public/admin read-only render of sanitized rich HTML.
 * Video placeholders become allowlisted embeds or MediaVideoPlayer binds.
 */
export function RichContent({ html, className }: Props) {
  const safe = sanitizeRichHtml(html)
  if (!safe) return null

  const segments = parseSegments(safe)

  return (
    <div className={['sf-rich-content', className].filter(Boolean).join(' ')}>
      {segments.map((seg, i) => {
        if (seg.kind === 'html') {
          if (!seg.html) return null
          return (
            <div
              // eslint-disable-next-line react/no-danger
              key={`h-${i}`}
              dangerouslySetInnerHTML={{ __html: seg.html }}
            />
          )
        }
        if (seg.kind === 'media') {
          return (
            <div key={`m-${i}`} className="sf-rich-video-embed sf-rich-video-file">
              <MediaVideoPlayer
                mediaId={seg.mediaId}
                src={seg.src}
                poster={seg.poster}
                title="Video"
              />
            </div>
          )
        }
        const src = videoEmbedSrc(seg.provider, seg.videoId)
        if (!src) return null
        return (
          <div key={`v-${i}`} className="sf-rich-video-embed">
            <iframe
              src={src}
              title={`${seg.provider} video`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              loading="lazy"
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
        )
      })}
    </div>
  )
}
