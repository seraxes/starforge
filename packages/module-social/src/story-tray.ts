import type { StoryTrayBubble } from './public/StoryTray'
import type {
  StoryBackground,
  StoryEffect,
  StorySticker,
  StoryTagChip,
  StoryTextLayer,
} from './stories'

export type StoryTrayRow = {
  storyId: string
  authorUserId: string
  mediaId: string
  seen: boolean
  mimeType?: string | null
  background?: StoryBackground | null
  layers?: StoryTextLayer[]
  effect?: StoryEffect | null
  tags?: StoryTagChip[]
  aiLabeled?: boolean
  stickers?: StorySticker[]
  musicProvider?: string | null
  musicTrackId?: string | null
  musicTitle?: string | null
  musicArtist?: string | null
  /** Cover zoom. Omitted on older rows → 1. */
  mediaScale?: number | null
  /** Focal point 0–1. Omitted → 0.5. */
  mediaX?: number | null
  mediaY?: number | null
}

function storyMusicFields(row: StoryTrayRow): Pick<
  StoryTrayBubble,
  'musicProvider' | 'musicTrackId' | 'musicTitle' | 'musicArtist'
> {
  return {
    musicProvider: row.musicProvider ?? null,
    musicTrackId: row.musicTrackId ?? null,
    musicTitle: row.musicTitle ?? null,
    musicArtist: row.musicArtist ?? null,
  }
}

function storyFrameFields(row: StoryTrayRow): Pick<
  StoryTrayBubble,
  'mediaScale' | 'mediaX' | 'mediaY'
> {
  return {
    mediaScale: row.mediaScale ?? 1,
    mediaX: row.mediaX ?? 0.5,
    mediaY: row.mediaY ?? 0.5,
  }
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
  /** Person mutes. Their stories leave the tray. Your own stories stay. */
  mutedAuthorIds?: ReadonlySet<string>
}): StoryTrayBubble[] {
  const viewer = input.viewerUserId.trim()
  const groupOthers = input.groupOthers !== false
  const muted = input.mutedAuthorIds
  const own: StoryTrayBubble[] = []
  const others: StoryTrayBubble[] = []
  const byAuthor = new Map<string, StoryTrayBubble>()

  for (const row of input.rows) {
    const storyId = row.storyId.trim()
    const authorId = row.authorUserId.trim()
    const mediaId = row.mediaId.trim()
    const background = row.background ?? null
    if (!storyId || !authorId || (!mediaId && !background)) continue
    if (muted && authorId !== viewer && muted.has(authorId)) continue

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
        background,
        layers: row.layers ?? [],
        effect: row.effect ?? null,
        tags: row.tags ?? [],
        aiLabeled: Boolean(row.aiLabeled),
        stickers: row.stickers ?? [],
        ...storyMusicFields(row),
        ...storyFrameFields(row),
        authorUserId: authorId,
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
        background,
        layers: row.layers ?? [],
        effect: row.effect ?? null,
        tags: row.tags ?? [],
        aiLabeled: Boolean(row.aiLabeled),
        stickers: row.stickers ?? [],
        ...storyMusicFields(row),
        ...storyFrameFields(row),
        authorUserId: authorId,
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
        background,
        layers: row.layers ?? [],
        effect: row.effect ?? null,
        tags: row.tags ?? [],
        aiLabeled: Boolean(row.aiLabeled),
        stickers: row.stickers ?? [],
        ...storyMusicFields(row),
        ...storyFrameFields(row),
        authorUserId: authorId,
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
 * Address that reopens this story (`pathname` + `search` + `#story-…`).
 * A blank id returns null so the caller does not copy a bare hash.
 */
export function storyShareUrl(
  pathname: string,
  search: string,
  storyId: string,
): string | null {
  const id = storyId.trim()
  const path = pathname.trim()
  if (!id || !path.startsWith('/')) return null
  const query = search.trim()
  const suffix = query ? (query.startsWith('?') ? query : `?${query}`) : ''
  return `${path}${suffix}#story-${encodeURIComponent(id)}`
}

/** Fill `%name%` / `%hours%` in a story-menu label. Unknown tokens stay. */
export function storyMenuText(
  template: string,
  values: Readonly<Record<string, string>>,
): string {
  return template.replace(/%(\w+)%/g, (token, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key] : token,
  )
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
