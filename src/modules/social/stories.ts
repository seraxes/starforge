/**
 * product:social stories — 24h media, seen/unseen, author viewer list.
 *
 * Visibility hides expired rows (expiresAt / expiredAt). Recording a view and
 * the author viewer list call canInteract — they do not re-derive the block rule.
 * Files stay in product:media; Social only stores mediaId. social.sweep marks
 * expiry on this same job (no second runner).
 */

import { canInteract, isSocialBanned, type CanInteractContext } from './interact'
import type { ResolvedMention } from './mentions-tags-saves'
import { classifyMediaMime, type MediaResolveResult } from './posts'

/** Story lifetime from create. */
export const STORY_TTL_MS = 24 * 60 * 60 * 1000

/** Max text overlay layers on one story (E1). */
export const STORY_LAYER_MAX = 5

/** Max characters on one text layer after HTML strip. */
export const STORY_LAYER_TEXT_MAX = 200

/** Max user tags on one story (E3). */
export const STORY_TAG_MAX = 10

export const STORY_LAYER_COLORS = ['paper', 'ink', 'primary', 'accent'] as const
export const STORY_LAYER_VARIANTS = ['plain', 'highlight', 'chip'] as const
export const STORY_LAYER_FACES = ['sans', 'serif', 'heavy'] as const
export const STORY_LAYER_SIZES = ['sm', 'md', 'lg'] as const
/** Placed Lottie stickers on one story. Separate from the 5 text layers. */
export const STORY_STICKER_MAX = 8
export const STORY_STICKER_SIZES = ['sm', 'md', 'lg'] as const

/** One CSS filter preset for the whole story (E2). Empty / missing → null. */
export const STORY_EFFECTS = ['grayscale', 'warm', 'cool', 'contrast', 'fade'] as const

export type StoryLayerColor = (typeof STORY_LAYER_COLORS)[number]
export type StoryLayerVariant = (typeof STORY_LAYER_VARIANTS)[number]
export type StoryLayerFace = (typeof STORY_LAYER_FACES)[number]
export type StoryLayerSize = (typeof STORY_LAYER_SIZES)[number]
export type StoryStickerSize = (typeof STORY_STICKER_SIZES)[number]

/** Lottie sticker placed at a fraction of the frame. Bytes stay in Media. */
export type StorySticker = {
  id: string
  mediaId: string
  x: number
  y: number
  size: StoryStickerSize
}
export type StoryEffect = (typeof STORY_EFFECTS)[number]

/** Text overlay painted at fractions of the story frame. */
export type StoryTextLayer = {
  id: string
  kind: 'text'
  text: string
  color: StoryLayerColor
  variant: StoryLayerVariant
  face: StoryLayerFace
  size: StoryLayerSize
  x: number
  y: number
}

/** Incoming pin before Profiles resolve (form JSON). */
export type StoryTagPin = {
  userId: string
  x: number
  y: number
}

/** Stored story mention row (E3). Not a layer. */
export type StoryMentionRecord = {
  id: string
  storyId: string
  mentionedUserId: string
  /** Handle snapshot from Profiles at write. */
  handle: string
  x: number
  y: number
  createdAt: Date
  updatedAt: Date
}

/** Viewer chip carried on the tray / StoryScreen. */
export type StoryTagChip = {
  userId: string
  handle: string
  x: number
  y: number
}

export type StoryRecord = {
  id: string
  authorUserId: string
  mediaId: string
  mimeType: string | null
  layers: StoryTextLayer[]
  /** CSS filter preset on the media element only. Null = no effect. */
  effect: StoryEffect | null
  /** Author AI disclosure. False when omitted or not a boolean. */
  aiLabeled: boolean
  /** Lottie stickers drawn over the media. Empty when none were placed. */
  stickers: StorySticker[]
  expiresAt: Date
  expiredAt: Date | null
  extensions: Record<string, unknown>
  createdAt: Date
  updatedAt: Date
}

export type StoryViewRecord = {
  id: string
  storyId: string
  userId: string
  createdAt: Date
  updatedAt: Date
}

export type StoryRefuseReason =
  | 'invalid'
  | 'not_found'
  | 'not_author'
  | 'banned'
  | 'blocked'
  | 'cannot_interact'
  | 'unknown_media'
  | 'invalid_media'
  | 'invalid_layer'
  | 'invalid_effect'
  | 'invalid_sticker'
  | 'unknown_sticker'
  | 'expired'
  | 'cannot_view'
  | 'disabled'

export type StoryMutationResult =
  | { ok: true; story: StoryRecord }
  | { ok: false; reason: StoryRefuseReason }

export type StoryViewMutationResult =
  | { ok: true; view: StoryViewRecord; write: 'insert' | 'update' }
  | { ok: false; reason: StoryRefuseReason }

export type StoryDeleteResult =
  | { ok: true; storyId: string }
  | { ok: false; reason: StoryRefuseReason }

export type DeleteStoryInput = {
  actorUserId: string
  storyId: string
}

export type CreateStoryInput = {
  authorUserId: string
  mediaId: string
  authorBannedAt?: Date | null
  /** Overlay layers (E1 text). Omitted → []. Invalid payload → invalid_layer. */
  layers?: unknown
  /** Effect preset (E2). Omitted / empty → null. Outside allowlist → invalid_effect. */
  effect?: unknown
  /**
   * AI disclosure (E4). Boolean true/false stored as-is. Form strings "1" / "true"
   * → true. Missing, empty, or any other payload → false. Never refuses create.
   */
  aiLabeled?: unknown
  /**
   * Lottie stickers `{ id, mediaId, x, y, size }[]`. Omitted → [].
   * Bad shape → invalid_sticker. A media id the resolver misses → unknown_sticker.
   */
  stickers?: unknown
  extensions?: Record<string, unknown>
}

function stripStoryLayerHtml(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/p>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function isStoryLayerColor(value: unknown): value is StoryLayerColor {
  return typeof value === 'string' && (STORY_LAYER_COLORS as readonly string[]).includes(value)
}

function isStoryLayerVariant(value: unknown): value is StoryLayerVariant {
  return typeof value === 'string' && (STORY_LAYER_VARIANTS as readonly string[]).includes(value)
}

function isStoryLayerFace(value: unknown): value is StoryLayerFace {
  return typeof value === 'string' && (STORY_LAYER_FACES as readonly string[]).includes(value)
}

function isStoryLayerSize(value: unknown): value is StoryLayerSize {
  return typeof value === 'string' && (STORY_LAYER_SIZES as readonly string[]).includes(value)
}

function isUnitFraction(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
}

/**
 * Normalize create-story layers. Empty text (after HTML strip) is dropped
 * before the 5-layer cap. Non-text kinds refuse with invalid_layer.
 */
export function normalizeStoryLayers(
  raw: unknown,
): { ok: true; layers: StoryTextLayer[] } | { ok: false; reason: 'invalid_layer' } {
  if (raw == null) return { ok: true, layers: [] }
  if (!Array.isArray(raw)) return { ok: false, reason: 'invalid_layer' }

  const layers: StoryTextLayer[] = []
  const seenIds = new Set<string>()

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, reason: 'invalid_layer' }
    }
    const row = entry as Record<string, unknown>
    if (row.kind !== 'text') return { ok: false, reason: 'invalid_layer' }

    const id = typeof row.id === 'string' ? row.id.trim() : ''
    if (!id) return { ok: false, reason: 'invalid_layer' }
    if (seenIds.has(id)) return { ok: false, reason: 'invalid_layer' }

    const textRaw = typeof row.text === 'string' ? row.text : ''
    const text = stripStoryLayerHtml(textRaw)
    if (!text) continue
    if (text.length > STORY_LAYER_TEXT_MAX) return { ok: false, reason: 'invalid_layer' }

    if (!isStoryLayerColor(row.color)) return { ok: false, reason: 'invalid_layer' }
    if (!isStoryLayerVariant(row.variant)) return { ok: false, reason: 'invalid_layer' }
    if (!isStoryLayerFace(row.face)) return { ok: false, reason: 'invalid_layer' }
    if (!isStoryLayerSize(row.size)) return { ok: false, reason: 'invalid_layer' }
    if (!isUnitFraction(row.x) || !isUnitFraction(row.y)) {
      return { ok: false, reason: 'invalid_layer' }
    }

    seenIds.add(id)
    layers.push({
      id,
      kind: 'text',
      text,
      color: row.color,
      variant: row.variant,
      face: row.face,
      size: row.size,
      x: row.x,
      y: row.y,
    })
    if (layers.length > STORY_LAYER_MAX) return { ok: false, reason: 'invalid_layer' }
  }

  return { ok: true, layers }
}

/** Coerce a stored jsonb value into text layers (read path). */
export function mapStoredStoryLayers(raw: unknown): StoryTextLayer[] {
  const normalized = normalizeStoryLayers(raw)
  return normalized.ok ? normalized.layers : []
}

/**
 * Normalize create-story effect. Empty string and missing → null.
 * An id outside the allowlist (including blur) refuses with invalid_effect.
 */
export function normalizeStoryEffect(
  raw: unknown,
): { ok: true; effect: StoryEffect | null } | { ok: false; reason: 'invalid_effect' } {
  if (raw == null) return { ok: true, effect: null }
  if (typeof raw !== 'string') return { ok: false, reason: 'invalid_effect' }
  const value = raw.trim()
  if (!value) return { ok: true, effect: null }
  if ((STORY_EFFECTS as readonly string[]).includes(value)) {
    return { ok: true, effect: value as StoryEffect }
  }
  return { ok: false, reason: 'invalid_effect' }
}

/** Coerce a stored effect column (read path). Unknown ids → null. */
export function mapStoredStoryEffect(raw: unknown): StoryEffect | null {
  const normalized = normalizeStoryEffect(raw)
  return normalized.ok ? normalized.effect : null
}

/** CSS class for the media element only — layers stay outside this class. */
export function storyEffectMediaClass(effect: StoryEffect | null | undefined): string {
  if (!effect) return ''
  return `sf-social-story-effect-${effect}`
}

/**
 * Normalize create-story AI disclosure. Never refuses.
 * Boolean true/false kept. Form "1" / "true" → true. Everything else → false.
 */
export function normalizeStoryAiLabeled(raw: unknown): boolean {
  if (raw === true) return true
  if (raw === false) return false
  if (typeof raw === 'string') {
    const value = raw.trim()
    if (value === '1' || value === 'true') return true
  }
  return false
}

function isStoryStickerSize(value: unknown): value is StoryStickerSize {
  return typeof value === 'string' && (STORY_STICKER_SIZES as readonly string[]).includes(value)
}

/**
 * Normalize placed Lottie stickers. Cap 8. Empty → [].
 * Bad shape, a duplicate id, or a ninth sticker → invalid_sticker.
 * Media existence is checked by the caller via resolveSticker.
 */
export function normalizeStoryStickers(
  raw: unknown,
): { ok: true; stickers: StorySticker[] } | { ok: false; reason: 'invalid_sticker' } {
  if (raw == null) return { ok: true, stickers: [] }
  if (!Array.isArray(raw)) return { ok: false, reason: 'invalid_sticker' }

  const stickers: StorySticker[] = []
  const seenIds = new Set<string>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, reason: 'invalid_sticker' }
    }
    const row = entry as Record<string, unknown>
    const id = typeof row.id === 'string' ? row.id.trim() : ''
    const mediaId = typeof row.mediaId === 'string' ? row.mediaId.trim() : ''
    if (!id || !mediaId || seenIds.has(id)) return { ok: false, reason: 'invalid_sticker' }
    if (!isUnitFraction(row.x) || !isUnitFraction(row.y)) {
      return { ok: false, reason: 'invalid_sticker' }
    }
    if (!isStoryStickerSize(row.size)) return { ok: false, reason: 'invalid_sticker' }
    seenIds.add(id)
    stickers.push({ id, mediaId, x: row.x, y: row.y, size: row.size })
    if (stickers.length > STORY_STICKER_MAX) return { ok: false, reason: 'invalid_sticker' }
  }
  return { ok: true, stickers }
}

/** Coerce a stored jsonb value into stickers (read path). Bad rows are dropped. */
export function mapStoredStoryStickers(raw: unknown): StorySticker[] {
  const normalized = normalizeStoryStickers(raw)
  return normalized.ok ? normalized.stickers : []
}

/**
 * Normalize create-story tag pins. Duplicate userId keeps one row (last wins).
 * Cap 10 after dedupe. Bad shape or an 11th unique pin → invalid.
 */
export function normalizeStoryTags(
  raw: unknown,
): { ok: true; tags: StoryTagPin[] } | { ok: false; reason: 'invalid' } {
  if (raw == null) return { ok: true, tags: [] }
  if (!Array.isArray(raw)) return { ok: false, reason: 'invalid' }

  const byUser = new Map<string, StoryTagPin>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return { ok: false, reason: 'invalid' }
    }
    const row = entry as Record<string, unknown>
    const userId = typeof row.userId === 'string' ? row.userId.trim() : ''
    if (!userId) return { ok: false, reason: 'invalid' }
    if (!isUnitFraction(row.x) || !isUnitFraction(row.y)) {
      return { ok: false, reason: 'invalid' }
    }
    byUser.set(userId, { userId, x: row.x, y: row.y })
    if (byUser.size > STORY_TAG_MAX) return { ok: false, reason: 'invalid' }
  }

  return { ok: true, tags: [...byUser.values()] }
}

export type StoryMentionsDecision =
  | {
      ok: true
      mentions: StoryMentionRecord[]
      /** Mentions passed to decideMentionNotifications. */
      notifyMentions: ResolvedMention[]
    }
  | { ok: false; reason: 'disabled' | 'cannot_interact' | 'invalid' }

/**
 * Build story mention rows after Profiles resolve. Tags are rows, not layers.
 * allowMentions off with any pin → disabled. Self / block / hidden / ban /
 * unresolved handle → cannot_interact (no row written for that tag — whole
 * create refuses so the story is not left half-tagged).
 */
export function decideStoryMentions(
  input: {
    authorUserId: string
    storyId: string
    tags: unknown
    allowMentions: boolean
  },
  opts: {
    resolveHandle: (userId: string) => string | null
    interactFor: (mentionedUserId: string) => CanInteractContext
    now?: Date
    newId?: () => string
  },
): StoryMentionsDecision {
  const authorUserId = input.authorUserId.trim()
  const storyId = input.storyId.trim()
  if (!authorUserId || !storyId) return { ok: false, reason: 'invalid' }

  const normalized = normalizeStoryTags(input.tags)
  if (!normalized.ok) return { ok: false, reason: 'invalid' }
  if (normalized.tags.length === 0) {
    return { ok: true, mentions: [], notifyMentions: [] }
  }
  if (!input.allowMentions) return { ok: false, reason: 'disabled' }

  const now = opts.now ?? new Date()
  const newId = opts.newId ?? (() => crypto.randomUUID())
  const mentions: StoryMentionRecord[] = []
  const notifyMentions: ResolvedMention[] = []

  for (const pin of normalized.tags) {
    if (pin.userId === authorUserId) {
      return { ok: false, reason: 'cannot_interact' }
    }
    const handleRaw = opts.resolveHandle(pin.userId)
    const handle = typeof handleRaw === 'string' ? handleRaw.trim().toLowerCase() : ''
    if (!handle) return { ok: false, reason: 'cannot_interact' }

    const ctx = opts.interactFor(pin.userId)
    if (
      isSocialBanned(ctx.actorBannedAt) ||
      isSocialBanned(ctx.otherBannedAt) ||
      !canInteract(authorUserId, pin.userId, ctx)
    ) {
      return { ok: false, reason: 'cannot_interact' }
    }

    mentions.push({
      id: newId(),
      storyId,
      mentionedUserId: pin.userId,
      handle,
      x: pin.x,
      y: pin.y,
      createdAt: now,
      updatedAt: now,
    })
    notifyMentions.push({ userId: pin.userId, handle })
  }

  return { ok: true, mentions, notifyMentions }
}

export type RecordStoryViewInput = {
  storyId: string
  userId: string
  interact: CanInteractContext
}

/** createdAt + lifetime. Default is 24 hours (`STORY_TTL_MS`). */
export function computeStoryExpiresAt(createdAt: Date, lifetimeMs: number = STORY_TTL_MS): Date {
  const ms = lifetimeMs > 0 ? lifetimeMs : STORY_TTL_MS
  return new Date(createdAt.getTime() + ms)
}

/** True when sweep already marked it, or the clock has passed expiresAt. */
export function isStoryExpired(story: StoryRecord, now: Date): boolean {
  if (story.expiredAt != null) return true
  return now.getTime() >= story.expiresAt.getTime()
}

/**
 * Read check for one story. Author always sees their own while it is active.
 * Others need canInteract with the author. Expired stories are hidden for everyone.
 */
export function canViewStory(
  viewerUserId: string,
  story: StoryRecord,
  ctx: {
    now: Date
    interact: CanInteractContext
  },
): boolean {
  if (isStoryExpired(story, ctx.now)) return false
  const viewer = viewerUserId.trim()
  const author = story.authorUserId.trim()
  if (!viewer || !author) return false
  if (viewer === author) return true
  return canInteract(viewer, author, ctx.interact)
}

/** Seen when a view row exists for this viewer + story. */
export function hasSeenStory(
  views: readonly StoryViewRecord[],
  userId: string,
  storyId: string,
): boolean {
  const uid = userId.trim()
  const sid = storyId.trim()
  if (!uid || !sid) return false
  return views.some((row) => row.userId === uid && row.storyId === sid)
}

/**
 * Active stories only (not expired). Used by /feed/stories and social-stories.
 */
export function selectActiveStories(
  stories: readonly StoryRecord[],
  now: Date,
): StoryRecord[] {
  return stories
    .filter((row) => !isStoryExpired(row, now))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

/**
 * Author viewer list. Omits the author and anyone who fails canInteract
 * (blocked / hidden / banned). Does not re-derive the block rule.
 */
export function listStoryViewerIds(
  story: StoryRecord,
  views: readonly StoryViewRecord[],
  resolveInteract: (viewerUserId: string) => CanInteractContext,
): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const view of views) {
    if (view.storyId !== story.id) continue
    const viewer = view.userId.trim()
    if (!viewer || viewer === story.authorUserId) continue
    if (seen.has(viewer)) continue
    const interact = resolveInteract(viewer)
    if (!canInteract(viewer, story.authorUserId, interact)) continue
    seen.add(viewer)
    out.push(viewer)
  }
  return out
}

export function decideCreateStory(
  input: CreateStoryInput,
  opts?: {
    now?: Date
    newId?: () => string
    resolveMedia?: (mediaId: string) => MediaResolveResult | null
    /** Public Lottie sticker. Null → unknown_sticker. */
    resolveSticker?: (mediaId: string) => { mediaId: string } | null
    /** Pack story lifetime. Omitted → 24 hours. */
    lifetimeMs?: number
    /** Pack allowStories switch. false → disabled. */
    storiesEnabled?: boolean
  },
): StoryMutationResult {
  const authorUserId = input.authorUserId.trim()
  const mediaId = input.mediaId.trim()
  if (!authorUserId || !mediaId) return { ok: false, reason: 'invalid' }
  if (opts?.storiesEnabled === false) return { ok: false, reason: 'disabled' }
  if (isSocialBanned(input.authorBannedAt ?? null)) {
    return { ok: false, reason: 'banned' }
  }

  const resolveMedia = opts?.resolveMedia
  if (!resolveMedia) return { ok: false, reason: 'unknown_media' }
  const media = resolveMedia(mediaId)
  if (!media) return { ok: false, reason: 'unknown_media' }
  const kind = classifyMediaMime(media.mimeType)
  if (kind !== 'image' && kind !== 'video') {
    return { ok: false, reason: 'invalid_media' }
  }

  const layersResult = normalizeStoryLayers(input.layers)
  if (!layersResult.ok) return { ok: false, reason: 'invalid_layer' }

  const effectResult = normalizeStoryEffect(input.effect)
  if (!effectResult.ok) return { ok: false, reason: 'invalid_effect' }

  const aiLabeled = normalizeStoryAiLabeled(input.aiLabeled)

  const stickersResult = normalizeStoryStickers(input.stickers)
  if (!stickersResult.ok) return { ok: false, reason: 'invalid_sticker' }
  const stickers: StorySticker[] = []
  for (const sticker of stickersResult.stickers) {
    const resolved = opts?.resolveSticker?.(sticker.mediaId) ?? null
    if (!resolved) return { ok: false, reason: 'unknown_sticker' }
    stickers.push({ ...sticker, mediaId: resolved.mediaId })
  }

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const story: StoryRecord = {
    id: newId(),
    authorUserId,
    mediaId: media.mediaId,
    mimeType: media.mimeType,
    layers: layersResult.layers,
    effect: effectResult.effect,
    aiLabeled,
    stickers,
    expiresAt: computeStoryExpiresAt(now, opts?.lifetimeMs),
    expiredAt: null,
    extensions: input.extensions ?? {},
    createdAt: now,
    updatedAt: now,
  }
  return { ok: true, story }
}

/**
 * Record a view. Calls canInteract with the author. Unique (userId, storyId):
 * a second view updates that row. Expired / cannot-view refuse.
 */
export function decideRecordStoryView(
  story: StoryRecord | null,
  current: StoryViewRecord | null,
  input: RecordStoryViewInput,
  opts?: { now?: Date; newId?: () => string },
): StoryViewMutationResult {
  if (!story) return { ok: false, reason: 'not_found' }
  const userId = input.userId.trim()
  if (!userId || story.id.trim() !== input.storyId.trim()) {
    return { ok: false, reason: 'invalid' }
  }

  const now = opts?.now ?? new Date()
  if (isStoryExpired(story, now)) return { ok: false, reason: 'expired' }

  if (userId !== story.authorUserId) {
    if (
      isSocialBanned(input.interact.actorBannedAt) ||
      isSocialBanned(input.interact.otherBannedAt)
    ) {
      return { ok: false, reason: 'banned' }
    }
    if (!canInteract(userId, story.authorUserId, input.interact)) {
      if (input.interact.isBlocked) return { ok: false, reason: 'blocked' }
      return { ok: false, reason: 'cannot_interact' }
    }
    if (!canViewStory(userId, story, { now, interact: input.interact })) {
      return { ok: false, reason: 'cannot_view' }
    }
  }

  const newId = opts?.newId ?? (() => crypto.randomUUID())
  if (current && current.storyId === story.id && current.userId === userId) {
    return {
      ok: true,
      write: 'update',
      view: { ...current, updatedAt: now },
    }
  }

  return {
    ok: true,
    write: 'insert',
    view: {
      id: newId(),
      storyId: story.id,
      userId,
      createdAt: now,
      updatedAt: now,
    },
  }
}

export type StorySweepDecision = {
  expireIds: string[]
  expiredAt: Date
}

/**
 * Story handler for social.sweep: mark rows past expiresAt.
 * Does not delete the Media file.
 */
export function decideStorySweep(
  stories: readonly StoryRecord[],
  now: Date,
): StorySweepDecision {
  const expireIds: string[] = []
  for (const story of stories) {
    if (story.expiredAt != null) continue
    if (now.getTime() < story.expiresAt.getTime()) continue
    expireIds.push(story.id)
  }
  return { expireIds, expiredAt: now }
}

export type StoryBag = {
  stories: Map<string, StoryRecord>
  views: Map<string, StoryViewRecord>
}

function viewKey(storyId: string, userId: string): string {
  return `${storyId}\0${userId}`
}

export function applyCreateStory(
  bag: StoryBag,
  input: CreateStoryInput,
  opts?: {
    now?: Date
    newId?: () => string
    resolveMedia?: (mediaId: string) => MediaResolveResult | null
    resolveSticker?: (mediaId: string) => { mediaId: string } | null
  },
): StoryMutationResult {
  const decision = decideCreateStory(input, opts)
  if (!decision.ok) return decision
  bag.stories.set(decision.story.id, decision.story)
  return decision
}

export function applyRecordStoryView(
  bag: StoryBag,
  input: RecordStoryViewInput,
  opts?: { now?: Date; newId?: () => string },
): StoryViewMutationResult {
  const story = bag.stories.get(input.storyId.trim()) ?? null
  const current =
    bag.views.get(viewKey(input.storyId.trim(), input.userId.trim())) ?? null
  const decision = decideRecordStoryView(story, current, input, opts)
  if (!decision.ok) return decision
  bag.views.set(viewKey(decision.view.storyId, decision.view.userId), decision.view)
  return decision
}

/**
 * Delete gate. The Media file stays in product:media.
 * Author always may. Social staff with canManagePosts may delete any story.
 */
export function decideDeleteStory(
  current: StoryRecord | null,
  input: DeleteStoryInput,
  opts?: { canManagePosts?: boolean },
): StoryDeleteResult {
  if (!current) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  const storyId = input.storyId.trim()
  if (!actor || !storyId || current.id.trim() !== storyId) {
    return { ok: false, reason: 'invalid' }
  }
  if (current.authorUserId !== actor && !opts?.canManagePosts) {
    return { ok: false, reason: 'not_author' }
  }
  return { ok: true, storyId: current.id }
}

export function applyDeleteStory(
  bag: StoryBag,
  input: DeleteStoryInput,
  opts?: { canManagePosts?: boolean },
): StoryDeleteResult {
  const story = bag.stories.get(input.storyId.trim()) ?? null
  const decision = decideDeleteStory(story, input, opts)
  if (!decision.ok) return decision
  bag.stories.delete(decision.storyId)
  for (const [key, view] of bag.views) {
    if (view.storyId === decision.storyId) bag.views.delete(key)
  }
  return decision
}

export function applyStorySweep(bag: StoryBag, now: Date): StorySweepDecision {
  const decision = decideStorySweep([...bag.stories.values()], now)
  for (const id of decision.expireIds) {
    const story = bag.stories.get(id)
    if (!story) continue
    bag.stories.set(id, {
      ...story,
      expiredAt: decision.expiredAt,
      updatedAt: decision.expiredAt,
    })
  }
  return decision
}

/** In-memory stories for unit tests — same unique view rules as the DB. */
export function createStoryMemory(opts?: {
  now?: () => Date
  newId?: () => string
  resolveMedia?: (mediaId: string) => MediaResolveResult | null
  resolveSticker?: (mediaId: string) => { mediaId: string } | null
}): {
  bag: StoryBag
  create: (input: CreateStoryInput) => StoryMutationResult
  recordView: (input: RecordStoryViewInput) => StoryViewMutationResult
  sweep: (now?: Date) => StorySweepDecision
  remove: (
    input: DeleteStoryInput,
    opts?: { canManagePosts?: boolean },
  ) => StoryDeleteResult
  getStory: (storyId: string) => StoryRecord | null
  getView: (storyId: string, userId: string) => StoryViewRecord | null
  listActive: (now?: Date) => StoryRecord[]
  listViewers: (
    storyId: string,
    resolveInteract: (viewerUserId: string) => CanInteractContext,
  ) => string[]
  canView: (
    viewerUserId: string,
    storyId: string,
    interact: CanInteractContext,
    now?: Date,
  ) => boolean
} {
  const bag: StoryBag = {
    stories: new Map(),
    views: new Map(),
  }
  const now = opts?.now ?? (() => new Date())
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const resolveMedia =
    opts?.resolveMedia ??
    ((mediaId: string) => ({
      mediaId: mediaId.trim(),
      mimeType: 'image/jpeg',
    }))

  return {
    bag,
    create: (input) =>
      applyCreateStory(bag, input, {
        now: now(),
        newId,
        resolveMedia,
        resolveSticker: opts?.resolveSticker,
      }),
    recordView: (input) =>
      applyRecordStoryView(bag, input, { now: now(), newId }),
    sweep: (at) => applyStorySweep(bag, at ?? now()),
    remove: (input, removeOpts) => applyDeleteStory(bag, input, removeOpts),
    getStory: (storyId) => bag.stories.get(storyId.trim()) ?? null,
    getView: (storyId, userId) =>
      bag.views.get(viewKey(storyId.trim(), userId.trim())) ?? null,
    listActive: (at) => selectActiveStories([...bag.stories.values()], at ?? now()),
    listViewers: (storyId, resolveInteract) => {
      const story = bag.stories.get(storyId.trim())
      if (!story) return []
      return listStoryViewerIds(story, [...bag.views.values()], resolveInteract)
    },
    canView: (viewerUserId, storyId, interact, at) => {
      const story = bag.stories.get(storyId.trim())
      if (!story) return false
      return canViewStory(viewerUserId, story, {
        now: at ?? now(),
        interact,
      })
    },
  }
}
