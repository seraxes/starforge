/**
 * product:social stories persistence — create, view, list, sweep expiry.
 * Media bytes stay in product:media; this pack only stores mediaId.
 */

import 'server-only'

import { and, desc, eq, gt, inArray, isNull, lte } from 'drizzle-orm'

import { db } from '@/core/db'
import { getReadyMusicProvider } from '@/core/music'
import { findMediaById, memberOwnsMedia } from '@/modules/media/api.server'
import { getPersonas } from '@/modules/profiles/api.server'

import { areBlocked, areFriends } from './friends-store'
import type { CanInteractContext } from './interact'
import { decideMentionNotifications } from './mentions-tags-saves'
import { getMemberBannedAt, isMemberAccountHidden } from './members-store'
import { storyLifetimeMs } from './pack-settings'
import { loadSocialModuleSettings } from './settings'
import { viewerMayModerateSocialContent } from './staff-grant'
import {
  STORY_TTL_MS,
  canViewStory,
  decideCreateStory,
  decideDeleteStory,
  decideRecordStoryView,
  decideStoryMentions,
  decideStorySweep,
  isStoryExpired,
  listStoryViewerIds,
  selectActiveStories,
  type CreateStoryInput,
  type DeleteStoryInput,
  type RecordStoryViewInput,
  type StoryDeleteResult,
  type StoryMentionRecord,
  type StoryMutationResult,
  type StoryRecord,
  type StoryRefuseReason,
  type StoryTagChip,
  type StoryViewMutationResult,
  type StoryViewRecord,
  mapStoredStoryBackground,
  mapStoredStoryEffect,
  mapStoredStoryLayers,
  mapStoredStoryMediaFrame,
  mapStoredStoryMusic,
  mapStoredStoryStickers,
  type StoryMusicSnapshot,
} from './stories'
import {
  sfSocialReactions,
  sfSocialReports,
  sfSocialStories,
  sfSocialStoryMentions,
  sfSocialStoryViews,
} from '@/modules/social/schema'

export type StorySweepDbResult = {
  expired: number
}

function mapStory(row: typeof sfSocialStories.$inferSelect): StoryRecord {
  const frame = mapStoredStoryMediaFrame(row.mediaScale, row.mediaX, row.mediaY)
  return {
    id: row.id,
    authorUserId: row.authorUserId,
    mediaId: row.mediaId,
    mimeType: row.mimeType,
    background: mapStoredStoryBackground(row.background),
    layers: mapStoredStoryLayers(row.layers),
    effect: mapStoredStoryEffect(row.effect),
    mediaScale: frame.scale,
    mediaX: frame.x,
    mediaY: frame.y,
    aiLabeled: Boolean(row.aiLabeled),
    stickers: mapStoredStoryStickers(row.stickers),
    ...mapStoredStoryMusic(row.musicProvider, row.musicTrackId, row.musicTitle, row.musicArtist),
    expiresAt: row.expiresAt,
    expiredAt: row.expiredAt,
    extensions: (row.extensions ?? {}) as Record<string, unknown>,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mapView(row: typeof sfSocialStoryViews.$inferSelect): StoryViewRecord {
  return {
    id: row.id,
    storyId: row.storyId,
    userId: row.userId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mapStoryMention(
  row: typeof sfSocialStoryMentions.$inferSelect,
): StoryMentionRecord {
  return {
    id: row.id,
    storyId: row.storyId,
    mentionedUserId: row.mentionedUserId,
    handle: row.handle,
    x: row.x,
    y: row.y,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mentionToChip(row: StoryMentionRecord): StoryTagChip {
  return {
    userId: row.mentionedUserId,
    handle: row.handle,
    x: row.x,
    y: row.y,
  }
}

async function resolveMediaForAuthor(
  authorUserId: string,
  mediaId: string,
): Promise<{ mediaId: string; mimeType: string | null } | null> {
  if (!(await memberOwnsMedia(authorUserId, mediaId))) return null
  const doc = await findMediaById(mediaId)
  if (!doc) return null
  return { mediaId: doc.id, mimeType: doc.mimeType ?? null }
}

async function interactBetween(
  actorUserId: string,
  otherUserId: string,
): Promise<CanInteractContext> {
  const actor = actorUserId.trim()
  const other = otherUserId.trim()
  const [blocked, actorHidden, otherHidden, actorBannedAt, otherBannedAt] =
    await Promise.all([
      actor && other && actor !== other ? areBlocked(actor, other) : Promise.resolve(false),
      isMemberAccountHidden(actor),
      isMemberAccountHidden(other),
      getMemberBannedAt(actor),
      getMemberBannedAt(other),
    ])
  return {
    isBlocked: blocked,
    actorHidden,
    otherHidden,
    actorBannedAt,
    otherBannedAt,
  }
}

export async function findStory(storyId: string): Promise<StoryRecord | null> {
  const id = storyId.trim()
  if (!id) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialStories)
      .where(eq(sfSocialStories.id, id))
      .limit(1)
    const row = rows[0]
    return row ? mapStory(row) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_stories|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

/** Active story the viewer may see. Expired, missing, blocked, and non-friend return null. */
export async function viewerCanSeeStory(
  viewerUserId: string,
  storyId: string,
): Promise<StoryRecord | null> {
  const story = await findStory(storyId)
  if (!story) return null
  const viewer = viewerUserId.trim()
  const author = story.authorUserId.trim()
  const interact = await interactBetween(viewer, author)
  const [friends, staff] = await Promise.all([
    viewer && author && viewer !== author ? areFriends(viewer, author) : Promise.resolve(false),
    viewer ? viewerMayModerateSocialContent(viewer) : Promise.resolve(false),
  ])
  if (
    !canViewStory(viewer, story, {
      now: new Date(),
      interact,
      areFriends: friends,
      canManagePosts: staff,
    })
  ) {
    return null
  }
  return story
}

export async function findStoryView(
  storyId: string,
  userId: string,
): Promise<StoryViewRecord | null> {
  const sid = storyId.trim()
  const uid = userId.trim()
  if (!sid || !uid) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialStoryViews)
      .where(
        and(eq(sfSocialStoryViews.storyId, sid), eq(sfSocialStoryViews.userId, uid)),
      )
      .limit(1)
    const row = rows[0]
    return row ? mapView(row) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_story_views|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

export async function createStory(
  input: Omit<CreateStoryInput, 'authorBannedAt'> & {
    mediaId: string
    /** Tag pins `{ userId, x, y }[]`. Invalid JSON is refused by the action. */
    tags?: unknown
  },
): Promise<StoryMutationResult> {
  const authorUserId = input.authorUserId.trim()
  const mediaId = input.mediaId.trim()
  if (!authorUserId) return { ok: false, reason: 'invalid' }

  const authorBannedAt = await getMemberBannedAt(authorUserId)
  const cache = new Map<string, { mediaId: string; mimeType: string | null } | null>()
  async function resolve(id: string) {
    if (cache.has(id)) return cache.get(id) ?? null
    const resolved = await resolveMediaForAuthor(authorUserId, id)
    cache.set(id, resolved)
    return resolved
  }
  // decideCreateStory is sync — pre-resolve once. Color canvases skip Media.
  const media = mediaId ? await resolve(mediaId) : null
  let lifetimeMs = STORY_TTL_MS
  let storiesEnabled = true
  let allowMentions = true
  try {
    const loaded = await loadSocialModuleSettings()
    lifetimeMs = storyLifetimeMs(loaded.settings.storyLifetimeHours)
    storiesEnabled = loaded.settings.allowStories
    allowMentions = loaded.settings.allowMentions
  } catch {
    lifetimeMs = STORY_TTL_MS
    storiesEnabled = true
    allowMentions = true
  }
  const stickerIds = new Set<string>()
  if (Array.isArray(input.stickers)) {
    for (const entry of input.stickers) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
      const stickerMediaId =
        typeof (entry as { mediaId?: unknown }).mediaId === 'string'
          ? (entry as { mediaId: string }).mediaId.trim()
          : ''
      if (stickerMediaId) stickerIds.add(stickerMediaId)
    }
  }
  const publicStickers = new Set<string>()
  for (const stickerMediaId of stickerIds) {
    const doc = await findMediaById(stickerMediaId)
    if (!doc || doc.private || doc.folder === 'forms') continue
    if ((doc.mimeType || '').toLowerCase() !== 'application/json') continue
    if (doc.purpose !== 'sticker') continue
    publicStickers.add(doc.id)
  }
  const musicProviderRaw =
    typeof input.musicProvider === 'string' ? input.musicProvider.trim() : ''
  const musicTrackRaw = typeof input.musicTrackId === 'string' ? input.musicTrackId.trim() : ''
  let resolvedMusic: StoryMusicSnapshot | null = null
  if (musicProviderRaw || musicTrackRaw) {
    const provider = getReadyMusicProvider(musicProviderRaw)
    if (provider) {
      try {
        const found = await provider.getTrack(musicTrackRaw, authorUserId)
        if (found.ok) {
          resolvedMusic = {
            provider: found.track.provider,
            trackId: found.track.trackId,
            title: found.track.title,
            artist: found.track.artist,
          }
        }
      } catch {
        console.error('story music getTrack failed')
        resolvedMusic = null
      }
    }
  }
  const decision = decideCreateStory(
    { ...input, authorUserId, mediaId, authorBannedAt },
    {
      resolveMedia: () => media,
      resolveSticker: (stickerMediaId) =>
        publicStickers.has(stickerMediaId) ? { mediaId: stickerMediaId } : null,
      resolveTrack: () => resolvedMusic,
      lifetimeMs,
      storiesEnabled,
    },
  )
  if (!decision.ok) return decision

  // Resolve tag handles through Profiles before insert so a refuse leaves no story.
  const tagUserIds = Array.isArray(input.tags)
    ? [
        ...new Set(
          input.tags
            .map((row) =>
              row && typeof row === 'object' && !Array.isArray(row)
                ? String((row as { userId?: unknown }).userId ?? '').trim()
                : '',
            )
            .filter(Boolean),
        ),
      ]
    : []
  const handleByUser = new Map<string, string>()
  if (tagUserIds.length > 0) {
    const personas = await getPersonas(tagUserIds, {
      userId: authorUserId,
      isRegistered: true,
      isAppAdmin: false,
      groupIds: [],
    })
    for (const id of tagUserIds) {
      const handle = personas.get(id)?.handle?.trim().toLowerCase() ?? ''
      if (handle) handleByUser.set(id, handle)
    }
  }
  const interactCache = new Map<string, CanInteractContext>()
  for (const id of tagUserIds) {
    interactCache.set(id, await interactBetween(authorUserId, id))
  }

  const mentionsDecision = decideStoryMentions(
    {
      authorUserId,
      storyId: decision.story.id,
      tags: input.tags,
      allowMentions,
    },
    {
      resolveHandle: (userId) => handleByUser.get(userId.trim()) ?? null,
      interactFor: (mentionedUserId) =>
        interactCache.get(mentionedUserId.trim()) ?? {
          isBlocked: false,
          actorHidden: false,
          otherHidden: false,
          actorBannedAt: null,
          otherBannedAt: null,
        },
      now: decision.story.createdAt,
    },
  )
  if (!mentionsDecision.ok) {
    return { ok: false, reason: mentionsDecision.reason }
  }

  try {
    await db.transaction(async (tx) => {
      await tx.insert(sfSocialStories).values({
        id: decision.story.id,
        authorUserId: decision.story.authorUserId,
        mediaId: decision.story.mediaId,
        mimeType: decision.story.mimeType,
        background: decision.story.background,
        layers: decision.story.layers,
        effect: decision.story.effect,
        mediaScale: decision.story.mediaScale,
        mediaX: decision.story.mediaX,
        mediaY: decision.story.mediaY,
        aiLabeled: decision.story.aiLabeled,
        stickers: decision.story.stickers,
        musicProvider: decision.story.musicProvider,
        musicTrackId: decision.story.musicTrackId,
        musicTitle: decision.story.musicTitle,
        musicArtist: decision.story.musicArtist,
        expiresAt: decision.story.expiresAt,
        expiredAt: null,
        extensions: decision.story.extensions,
        createdAt: decision.story.createdAt,
        updatedAt: decision.story.updatedAt,
      })
      if (mentionsDecision.mentions.length > 0) {
        await tx.insert(sfSocialStoryMentions).values(
          mentionsDecision.mentions.map((row) => ({
            id: row.id,
            storyId: row.storyId,
            mentionedUserId: row.mentionedUserId,
            handle: row.handle,
            x: row.x,
            y: row.y,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
          })),
        )
      }
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_stor|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  if (mentionsDecision.notifyMentions.length > 0) {
    const notifyDecision = decideMentionNotifications(
      authorUserId,
      mentionsDecision.notifyMentions,
      (mentionedUserId) =>
        interactCache.get(mentionedUserId.trim()) ?? {
          isBlocked: false,
          actorHidden: false,
          otherHidden: false,
          actorBannedAt: null,
          otherBannedAt: null,
        },
    )
    for (const _userId of notifyDecision.notifyUserIds) {
      try {
        // Soft-fail — no notifications pack yet; list is decided for later wiring.
      } catch {
        // Notify must not roll back the story.
      }
    }
  }

  return decision
}

export async function recordStoryView(
  input: Omit<RecordStoryViewInput, 'interact'> & { storyId: string; userId: string },
): Promise<StoryViewMutationResult> {
  const story = await findStory(input.storyId)
  if (!story) return { ok: false, reason: 'not_found' }
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  const interact = await interactBetween(userId, story.authorUserId)
  const [friends, staff] = await Promise.all([
    userId !== story.authorUserId ? areFriends(userId, story.authorUserId) : Promise.resolve(false),
    viewerMayModerateSocialContent(userId),
  ])
  const current = await findStoryView(story.id, userId)
  const decision = decideRecordStoryView(story, current, {
    storyId: story.id,
    userId,
    interact,
    areFriends: friends,
    canManagePosts: staff,
  })
  if (!decision.ok) return decision

  try {
    if (decision.write === 'update') {
      await db
        .update(sfSocialStoryViews)
        .set({ updatedAt: decision.view.updatedAt })
        .where(eq(sfSocialStoryViews.id, decision.view.id))
    } else {
      await db
        .insert(sfSocialStoryViews)
        .values({
          id: decision.view.id,
          storyId: decision.view.storyId,
          userId: decision.view.userId,
          createdAt: decision.view.createdAt,
          updatedAt: decision.view.updatedAt,
        })
        .onConflictDoUpdate({
          target: [sfSocialStoryViews.userId, sfSocialStoryViews.storyId],
          set: { updatedAt: decision.view.updatedAt },
        })
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_story_views|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  return decision
}

type SocialDbTx = Parameters<Parameters<typeof db.transaction>[0]>[0]

async function persistDeleteStory(tx: SocialDbTx, storyId: string): Promise<void> {
  await tx
    .delete(sfSocialStoryViews)
    .where(eq(sfSocialStoryViews.storyId, storyId))
  await tx
    .delete(sfSocialStoryMentions)
    .where(eq(sfSocialStoryMentions.storyId, storyId))
  await tx
    .delete(sfSocialReactions)
    .where(
      and(eq(sfSocialReactions.targetType, 'story'), eq(sfSocialReactions.targetId, storyId)),
    )
  // Story reports have no keep rule (unlike post delete). Close open rows so
  // the queue does not keep an open report for a missing story. Resolve still
  // updates the same report id after this delete.
  await tx
    .update(sfSocialReports)
    .set({ status: 'dismissed', updatedAt: new Date() })
    .where(
      and(eq(sfSocialReports.storyId, storyId), eq(sfSocialReports.status, 'open')),
    )
  await tx.delete(sfSocialStories).where(eq(sfSocialStories.id, storyId))
}

/**
 * Delete a story. Author, or Social staff with canManagePosts.
 * View, mention, and reaction rows go in the same transaction. Open story
 * reports close. The Media file stays.
 * Pass `tx` to join an outer transaction (report resolve).
 */
export async function deleteStory(
  input: DeleteStoryInput,
  gates?: { canManagePosts?: boolean; tx?: SocialDbTx },
): Promise<StoryDeleteResult> {
  const current = await findStory(input.storyId)
  const result = decideDeleteStory(current, input, {
    canManagePosts: gates?.canManagePosts,
  })
  if (!result.ok) return result

  try {
    if (gates?.tx) {
      await persistDeleteStory(gates.tx, result.storyId)
    } else {
      await db.transaction(async (tx) => {
        await persistDeleteStory(tx, result.storyId)
      })
    }
  } catch (error) {
    if (gates?.tx) throw error
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_stor|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  return result
}

/** Active stories for the tray / directory (not expired). */
export async function listActiveStories(opts?: {
  authorUserIds?: string[]
  limit?: number
  now?: Date
}): Promise<StoryRecord[]> {
  const now = opts?.now ?? new Date()
  const limit =
    typeof opts?.limit === 'number' && opts.limit > 0
      ? Math.min(Math.floor(opts.limit), 100)
      : 48
  try {
    const conditions = [isNull(sfSocialStories.expiredAt), gt(sfSocialStories.expiresAt, now)]
    if (opts?.authorUserIds && opts.authorUserIds.length > 0) {
      conditions.push(inArray(sfSocialStories.authorUserId, opts.authorUserIds))
    }
    const rows = await db
      .select()
      .from(sfSocialStories)
      .where(and(...conditions))
      .orderBy(desc(sfSocialStories.createdAt))
      .limit(limit)
    return selectActiveStories(rows.map(mapStory), now)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_stories|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

/** Stories by author that are still active (composer / own tray). */
export async function listMyActiveStories(
  authorUserId: string,
  opts?: { limit?: number; now?: Date },
): Promise<StoryRecord[]> {
  const id = authorUserId.trim()
  if (!id) return []
  return listActiveStories({
    authorUserIds: [id],
    limit: opts?.limit,
    now: opts?.now,
  })
}

export type StoryTrayItem = {
  story: StoryRecord
  seen: boolean
  /** User tags for this story (one query for the tray). */
  tags: StoryTagChip[]
}

/** Friends' + own active stories with seen flag for the viewer. */
export async function listStoryTray(
  viewerUserId: string,
  authorUserIds: string[],
  opts?: { limit?: number; now?: Date },
): Promise<StoryTrayItem[]> {
  const viewer = viewerUserId.trim()
  const authors = [...new Set(authorUserIds.map((id) => id.trim()).filter(Boolean))]
  if (viewer && !authors.includes(viewer)) authors.push(viewer)
  if (authors.length === 0) return []

  const stories = await listActiveStories({
    authorUserIds: authors,
    limit: opts?.limit,
    now: opts?.now,
  })
  if (stories.length === 0) return []

  const storyIds = stories.map((row) => row.id)
  let views: StoryViewRecord[] = []
  if (viewer) {
    try {
      const rows = await db
        .select()
        .from(sfSocialStoryViews)
        .where(
          and(
            eq(sfSocialStoryViews.userId, viewer),
            inArray(sfSocialStoryViews.storyId, storyIds),
          ),
        )
      views = rows.map(mapView)
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      if (!/sf_social_story_views|does not exist|relation/i.test(msg)) throw error
    }
  }

  const tagsByStory = new Map<string, StoryTagChip[]>()
  try {
    const mentionRows = await db
      .select()
      .from(sfSocialStoryMentions)
      .where(inArray(sfSocialStoryMentions.storyId, storyIds))
    for (const row of mentionRows) {
      const chip = mentionToChip(mapStoryMention(row))
      const list = tagsByStory.get(row.storyId) ?? []
      list.push(chip)
      tagsByStory.set(row.storyId, list)
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (!/sf_social_story_mentions|does not exist|relation/i.test(msg)) throw error
  }

  const seenIds = new Set(views.map((row) => row.storyId))
  return stories.map((story) => ({
    story,
    seen: seenIds.has(story.id),
    tags: tagsByStory.get(story.id) ?? [],
  }))
}

/** Author-only viewer list; blocked / hidden / banned viewers omitted. */
export async function listStoryViewersForAuthor(
  storyId: string,
  authorUserId: string,
): Promise<string[]> {
  const story = await findStory(storyId)
  if (!story || story.authorUserId !== authorUserId.trim()) return []
  if (isStoryExpired(story, new Date())) return []

  let views: StoryViewRecord[] = []
  try {
    const rows = await db
      .select()
      .from(sfSocialStoryViews)
      .where(eq(sfSocialStoryViews.storyId, story.id))
    views = rows.map(mapView)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_story_views|does not exist|relation/i.test(msg)) return []
    throw error
  }

  const out: string[] = []
  const seen = new Set<string>()
  for (const view of views) {
    if (view.storyId !== story.id) continue
    const viewer = view.userId.trim()
    if (!viewer || viewer === story.authorUserId) continue
    if (seen.has(viewer)) continue
    const interact = await interactBetween(viewer, story.authorUserId)
    if (listStoryViewerIds(story, [view], () => interact).includes(viewer)) {
      seen.add(viewer)
      out.push(viewer)
    }
  }
  return out
}

/**
 * Apply decideStorySweep against open stories in the DB.
 * Marks expiredAt; does not delete the Media file.
 */
export async function applyStorySweepFromDb(
  now = new Date(),
): Promise<StorySweepDbResult> {
  try {
    const openRows = await db
      .select()
      .from(sfSocialStories)
      .where(and(isNull(sfSocialStories.expiredAt), lte(sfSocialStories.expiresAt, now)))

    const stories = openRows.map(mapStory)
    if (stories.length === 0) return { expired: 0 }

    const decision = decideStorySweep(stories, now)
    if (decision.expireIds.length === 0) return { expired: 0 }

    await db
      .update(sfSocialStories)
      .set({ expiredAt: decision.expiredAt, updatedAt: decision.expiredAt })
      .where(inArray(sfSocialStories.id, decision.expireIds))

    return { expired: decision.expireIds.length }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_stories|does not exist|relation/i.test(msg)) {
      return { expired: 0 }
    }
    throw error
  }
}

export type { StoryRefuseReason }
