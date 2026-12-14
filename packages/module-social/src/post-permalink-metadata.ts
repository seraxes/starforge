/**
 * Open Graph card for a post permalink. No database and no React.
 *
 * The public layout title template is `%s — ${siteName}`, so `title` is the
 * bare label. `openGraph.title` and `twitter.title` include the site name once.
 * Friends, only_me, group, and posts a guest cannot read stay a generic noindex card.
 */

import type { Metadata } from 'next'

/** Document title length. Longer bodies keep a word-bounded prefix. */
const TITLE_LIMIT = 70

/** Meta description length. A short slice, longer than the title when the body is long. */
const DESCRIPTION_LIMIT = 160

export type PostPermalinkMetadataInput = {
  siteName: string
  audience: string
  body: string
  imageUrl?: string | null
  guestCanRead: boolean
}

/**
 * Public posts a guest may read use the start of the body, a short description,
 * and the image. Every other audience (or guestCanRead false) is title "Post",
 * robots noindex, with the body and image left out of the card.
 */
export function buildPostPermalinkMetadata(input: PostPermalinkMetadataInput): Metadata {
  const siteName = input.siteName.trim()
  const shareable = input.audience === 'public' && input.guestCanRead
  const plain = shareable ? plainPostText(input.body) : ''
  const documentTitle = plain ? clip(plain, TITLE_LIMIT) : 'Post'
  const description = plain ? clip(plain, DESCRIPTION_LIMIT) : undefined
  const image = shareable ? trimmedImage(input.imageUrl) : undefined
  const shareTitle = siteName ? `${documentTitle} — ${siteName}` : documentTitle

  return {
    title: documentTitle,
    description,
    ...(shareable ? {} : { robots: 'noindex' }),
    openGraph: {
      title: shareTitle,
      description,
      type: 'website',
      ...(siteName ? { siteName } : {}),
      ...(image
        ? {
            images: [
              {
                url: image,
                alt: documentTitle,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title: shareTitle,
      description,
      ...(image ? { images: [image] } : {}),
    },
  }
}

function plainPostText(body: string): string {
  return body
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/p>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function clip(text: string, limit: number): string {
  if (text.length <= limit) return text
  const head = text.slice(0, limit)
  const space = head.lastIndexOf(' ')
  if (space >= Math.floor(limit * 0.6)) return head.slice(0, space)
  return head
}

function trimmedImage(imageUrl: string | null | undefined): string | undefined {
  const raw = typeof imageUrl === 'string' ? imageUrl.trim() : ''
  return raw || undefined
}
