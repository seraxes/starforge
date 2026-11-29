import type { StoryTrayBubble } from './public/StoryTray'

export type StoryTrayRow = {
  storyId: string
  authorUserId: string
  mediaId: string
  seen: boolean
  mimeType?: string | null
}

/**
 * Tray order: every story the viewer posted (newest first, as given), then
 * other people. Others collapse to one cover per author unless `groupOthers`
 * is false. The create card is not a story — callers keep the profile photo
 * on the plus separately.
 */
export function arrangeStoryTray(input: {
  rows: readonly StoryTrayRow[]
  viewerUserId: string
  surfaceHref: string
  yourStoryLabel: string
  labelForAuthor: (authorUserId: string) => string
  /** App admin / Social staff may delete any story in the row. */
  canModerate?: boolean
  /** Feed groups friends to one cover. The stories directory lists each. */
  groupOthers?: boolean
}): StoryTrayBubble[] {
  const viewer = input.viewerUserId.trim()
  const groupOthers = input.groupOthers !== false
  const own: StoryTrayBubble[] = []
  const others: StoryTrayBubble[] = []
  const byAuthor = new Map<string, StoryTrayBubble>()

  for (const row of input.rows) {
    const storyId = row.storyId.trim()
    const authorId = row.authorUserId.trim()
    const mediaId = row.mediaId.trim()
    if (!storyId || !authorId || !mediaId) continue

    if (viewer && authorId === viewer) {
      own.push({
        key: storyId,
        storyId,
        mediaId,
        label: input.yourStoryLabel,
        seen: true,
        href: storyHref(input.surfaceHref, storyId),
        deletable: true,
        mimeType: row.mimeType ?? null,
      })
      continue
    }

    if (!groupOthers) {
      others.push({
        key: storyId,
        storyId,
        mediaId,
        label: input.labelForAuthor(authorId),
        seen: row.seen,
        href: storyHref(input.surfaceHref, storyId),
        deletable: Boolean(input.canModerate),
        mimeType: row.mimeType ?? null,
      })
      continue
    }

    const existing = byAuthor.get(authorId)
    if (!existing) {
      byAuthor.set(authorId, {
        key: authorId,
        storyId,
        mediaId,
        label: input.labelForAuthor(authorId),
        seen: row.seen,
        href: storyHref(input.surfaceHref, storyId),
        deletable: Boolean(input.canModerate),
        mimeType: row.mimeType ?? null,
      })
      continue
    }
    if (!row.seen) existing.seen = false
  }

  const friends = groupOthers ? [...byAuthor.values()] : others
  if (groupOthers) {
    friends.sort((a, b) => {
      if (a.seen !== b.seen) return a.seen ? 1 : -1
      return 0
    })
  }
  return [...own, ...friends]
}

function storyHref(surfaceHref: string, storyId: string): string {
  return `${surfaceHref}#story-${encodeURIComponent(storyId)}`
}

/**
 * After posting, a stories-directory URL goes back to the feed.
 * Already on the feed → null (close the form and refresh in place).
 */
export function storyFeedReturnPath(pathname: string): string | null {
  const path = pathname.trim()
  if (!/\/feed\/stories\/?$/.test(path)) return null
  const feed = path.replace(/\/stories\/?$/, '')
  return feed || '/feed'
}
