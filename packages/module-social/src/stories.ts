/**
 * product:social stories — 24h media, seen/unseen, author viewer list.
 *
 * Visibility hides expired rows (expiresAt / expiredAt). Recording a view and
 * the author viewer list call canInteract — they do not re-derive the block rule.
 * Files stay in product:media; Social only stores mediaId. social.sweep marks
 * expiry on this same job (no second runner).
 */

import { isMusicProviderId, type MusicProviderId } from '@/core/music/types'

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

/**
 * Content palette for story and reel lettering. The layer stores these ids.
 * Hex is paint-only and must stay off skin tokens.
 * Decision: docs/project-context/docs/decisions/2026-12-21-story-lettering-palette.md
 */
export const STORY_LAYER_PALETTE = [
  'white',
  'black',
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
] as const
/** background → stroke → plain, then back to background. */
export const STORY_LAYER_STYLES = ['background', 'stroke', 'plain'] as const
export const STORY_LAYER_FACES = ['sans', 'serif', 'heavy'] as const
export const STORY_LAYER_SIZES = ['sm', 'md', 'lg'] as const
/** Placed Lottie stickers on one story. Separate from the 5 text layers. */
export const STORY_STICKER_MAX = 8
export const STORY_STICKER_SIZES = ['sm', 'md', 'lg'] as const

/** One CSS filter preset for the whole story (E2). Empty / missing → null. */
export const STORY_EFFECTS = ['grayscale', 'warm', 'cool', 'contrast', 'fade'] as const

/**
 * Old color-canvas rows. New creates store null and require a Media file.
 * Ids still map to skin-token classes for those rows.
 */
export const STORY_BACKGROUNDS = [
  'paper',
  'ink',
  'primary',
  'secondary',
  'accent',
  'primary-strong',
  'secondary-strong',
  'grad-primary-accent',
  'grad-secondary-primary',
  'grad-accent-ink',
  'grad-paper-primary',
  'grad-ink-secondary',
] as const

export type StoryLayerPaletteId = (typeof STORY_LAYER_PALETTE)[number]
export type StoryLayerStyle = (typeof STORY_LAYER_STYLES)[number]
export type StoryLayerFace = (typeof STORY_LAYER_FACES)[number]
export type StoryLayerSize = (typeof STORY_LAYER_SIZES)[number]

/** Paint hex for a palette id. Not written on the layer. */
export const STORY_LAYER_PALETTE_HEX: Record<StoryLayerPaletteId, string> = {
  white: '#ffffff',
  black: '#161616',
  red: '#e11d2e',
  orange: '#f97316',
  yellow: '#f5c518',
  green: '#1f9d55',
  blue: '#2563eb',
  purple: '#7c3aed',
}

/** Light ids take a black outline; the others take white. Not stored. */
const STORY_LAYER_PALETTE_LIGHT: Record<StoryLayerPaletteId, boolean> = {
  white: true,
  black: false,
  red: false,
  orange: true,
  yellow: true,
  green: false,
  blue: false,
  purple: false,
}

/** Read path: old token colors → nearest palette id. */
const STORY_LAYER_LEGACY_COLOR = {
  paper: 'white',
  ink: 'black',
  primary: 'blue',
  accent: 'orange',
} as const

/** Contrast outline for `stroke`, and the default fill when a legacy highlight is read. */
export function storyLayerOutlineId(color: StoryLayerPaletteId): 'white' | 'black' {
  return STORY_LAYER_PALETTE_LIGHT[color] ? 'black' : 'white'
}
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
export type StoryBackground = (typeof STORY_BACKGROUNDS)[number]

/** Text overlay painted at fractions of the story frame. */
export type StoryTextLayer = {
  id: string
  kind: 'text'
  text: string
  /** Palette id. Not hex. */
  color: StoryLayerPaletteId
  /**
   * Fill palette id when `style` is `background`.
   * Null for `stroke` (contrast outline is derived) and `plain`.
   */
  fill: StoryLayerPaletteId | null
  style: StoryLayerStyle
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
  /**
   * Old color-canvas id. Null on new rows (a Media file is required).
   */
  background: StoryBackground | null
  layers: StoryTextLayer[]
  /** CSS filter preset on the media element only. Null = no effect. */
  effect: StoryEffect | null
  /**
   * Cover zoom of the original file inside the fixed frame.
   * 1 fills the frame. About 1–3. The file is not cropped.
   */
  mediaScale: number
  /** Focal point across the file, 0–1. 0.5 is the center. */
  mediaX: number
  /** Focal point down the file, 0–1. 0.5 is the center. */
  mediaY: number
  /** Author AI disclosure. False when omitted or not a boolean. */
  aiLabeled: boolean
  /** Lottie stickers drawn over the media. Empty when none were placed. */
  stickers: StorySticker[]
  /**
   * Licensed catalog provider. Null when the story has no track.
   * The preview URL is not stored.
   */
  musicProvider: MusicProviderId | null
  /** Catalog track id. One track. */
  musicTrackId: string | null
  /** Title snapshot from getTrack at create. */
  musicTitle: string | null
  /** Artist snapshot from getTrack at create. */
  musicArtist: string | null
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
  | 'invalid_media_frame'
  | 'invalid_layer'
  | 'invalid_effect'
  | 'invalid_background'
  | 'invalid_sticker'
  | 'unknown_sticker'
  | 'unknown_music'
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
   * Cover zoom. Omitted → 1 (the file fills the frame).
   * Outside about 1–3 → invalid_media_frame. The Media file stays original.
   */
  mediaScale?: unknown
  /** Focal point 0–1. Omitted → 0.5. Outside 0–1 → invalid_media_frame. */
  mediaX?: unknown
  /** Focal point 0–1. Omitted → 0.5. Outside 0–1 → invalid_media_frame. */
  mediaY?: unknown
  /**
   * Ignored on create. New rows store null. A story with no Media file
   * refuses with invalid_media, including when this is the only canvas.
   */
  background?: unknown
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
  /**
   * One licensed catalog track. Both empty → no music.
   * Create re-resolves with getTrack. An unknown id refuses.
   * The preview URL is not accepted here.
   */
  musicProvider?: unknown
  musicTrackId?: unknown
  extensions?: Record<string, unknown>
}

/** Title and artist returned by getTrack. Not a preview URL. */
export type StoryMusicSnapshot = {
  provider: MusicProviderId
  trackId: string
  title: string
  artist: string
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

function isStoryLayerPalette(value: unknown): value is StoryLayerPaletteId {
  return typeof value === 'string' && (STORY_LAYER_PALETTE as readonly string[]).includes(value)
}

function isStoryLayerStyle(value: unknown): value is StoryLayerStyle {
  return typeof value === 'string' && (STORY_LAYER_STYLES as readonly string[]).includes(value)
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

    if (!isStoryLayerPalette(row.color)) return { ok: false, reason: 'invalid_layer' }
    if (!isStoryLayerStyle(row.style)) return { ok: false, reason: 'invalid_layer' }
    let fill: StoryLayerPaletteId | null = null
    if (row.fill != null && !(typeof row.fill === 'string' && row.fill.trim() === '')) {
      if (!isStoryLayerPalette(row.fill)) return { ok: false, reason: 'invalid_layer' }
      fill = row.fill
    }
    if (row.style === 'background') {
      if (!fill) return { ok: false, reason: 'invalid_layer' }
    } else {
      fill = null
    }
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
      fill,
      style: row.style,
      face: row.face,
      size: row.size,
      x: row.x,
      y: row.y,
    })
    if (layers.length > STORY_LAYER_MAX) return { ok: false, reason: 'invalid_layer' }
  }

  return { ok: true, layers }
}

/**
 * Commit in-place overlay text. Empty after HTML strip drops the layer
 * (`text: null`). Overlong text refuses with `invalid_layer`.
 */
export function commitStoryLayerText(
  raw: string,
): { ok: true; text: string | null } | { ok: false; reason: 'invalid_layer' } {
  const text = stripStoryLayerHtml(raw)
  if (!text) return { ok: true, text: null }
  if (text.length > STORY_LAYER_TEXT_MAX) return { ok: false, reason: 'invalid_layer' }
  return { ok: true, text }
}

/**
 * Read path. `highlight` and `chip` become `background`.
 * `paper|ink|primary|accent` become the nearest palette id.
 * A background style with no fill gets the contrast id.
 */
function migrateStoredStoryLayer(entry: unknown): unknown {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return entry
  const row: Record<string, unknown> = { ...(entry as Record<string, unknown>) }
  if (typeof row.color === 'string' && row.color in STORY_LAYER_LEGACY_COLOR) {
    row.color = STORY_LAYER_LEGACY_COLOR[row.color as keyof typeof STORY_LAYER_LEGACY_COLOR]
  }
  const styleKnown = isStoryLayerStyle(row.style)
  if (!styleKnown && typeof row.variant === 'string') {
    if (row.variant === 'highlight' || row.variant === 'chip') row.style = 'background'
    else if (row.variant === 'plain') row.style = 'plain'
  }
  if (
    row.style === 'background' &&
    (row.fill == null || (typeof row.fill === 'string' && row.fill.trim() === ''))
  ) {
    const color = isStoryLayerPalette(row.color) ? row.color : 'white'
    row.fill = storyLayerOutlineId(color)
  }
  return row
}

/** Coerce a stored jsonb value into text layers (read path). */
export function mapStoredStoryLayers(raw: unknown): StoryTextLayer[] {
  if (!Array.isArray(raw)) {
    const normalized = normalizeStoryLayers(raw)
    return normalized.ok ? normalized.layers : []
  }
  const normalized = normalizeStoryLayers(raw.map(migrateStoredStoryLayer))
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

/** Scale 1 covers the fixed frame. The upper end is a close crop, still the original file. */
export const STORY_MEDIA_SCALE_MIN = 1
export const STORY_MEDIA_SCALE_MAX = 3

export type StoryMediaFrame = {
  scale: number
  x: number
  y: number
}

/** Cover, centered. Omitted create fields land here. */
export const STORY_MEDIA_FRAME_DEFAULT: StoryMediaFrame = {
  scale: STORY_MEDIA_SCALE_MIN,
  x: 0.5,
  y: 0.5,
}

/** Inline paint shared by the editor, the viewer, and tray bubbles. */
export type StoryMediaFrameStyle = {
  objectFit: 'cover'
  objectPosition: string
  transform: string
  transformOrigin: string
}

function readOptionalFrameNumber(
  raw: unknown,
): { kind: 'omit' } | { kind: 'bad' } | { kind: 'value'; value: number } {
  if (raw === undefined || raw === null) return { kind: 'omit' }
  if (typeof raw === 'string' && raw.trim() === '') return { kind: 'omit' }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return { kind: 'bad' }
    return { kind: 'value', value: raw }
  }
  if (typeof raw === 'string') {
    const value = Number(raw.trim())
    if (!Number.isFinite(value)) return { kind: 'bad' }
    return { kind: 'value', value }
  }
  return { kind: 'bad' }
}

/**
 * Create-story frame. Omitted fields use the cover default.
 * A present value outside scale 1–3 or focal point 0–1 refuses.
 */
export function normalizeStoryMediaFrame(input: {
  scale?: unknown
  x?: unknown
  y?: unknown
}): { ok: true; frame: StoryMediaFrame } | { ok: false; reason: 'invalid_media_frame' } {
  const scale = readOptionalFrameNumber(input.scale)
  const x = readOptionalFrameNumber(input.x)
  const y = readOptionalFrameNumber(input.y)
  if (scale.kind === 'bad' || x.kind === 'bad' || y.kind === 'bad') {
    return { ok: false, reason: 'invalid_media_frame' }
  }
  const frame: StoryMediaFrame = {
    scale: scale.kind === 'value' ? scale.value : STORY_MEDIA_FRAME_DEFAULT.scale,
    x: x.kind === 'value' ? x.value : STORY_MEDIA_FRAME_DEFAULT.x,
    y: y.kind === 'value' ? y.value : STORY_MEDIA_FRAME_DEFAULT.y,
  }
  if (
    frame.scale < STORY_MEDIA_SCALE_MIN ||
    frame.scale > STORY_MEDIA_SCALE_MAX ||
    frame.x < 0 ||
    frame.x > 1 ||
    frame.y < 0 ||
    frame.y > 1
  ) {
    return { ok: false, reason: 'invalid_media_frame' }
  }
  return { ok: true, frame }
}

/** Read path. An out-of-range stored frame falls back to cover at the center. */
export function mapStoredStoryMediaFrame(
  scaleRaw: unknown,
  xRaw: unknown,
  yRaw: unknown,
): StoryMediaFrame {
  const normalized = normalizeStoryMediaFrame({ scale: scaleRaw, x: xRaw, y: yRaw })
  return normalized.ok ? normalized.frame : { ...STORY_MEDIA_FRAME_DEFAULT }
}

/** Same as mapStoredStoryMediaFrame for bubbles that may omit the fields. */
export function storyMediaFrameOrDefault(
  scale?: number | null,
  x?: number | null,
  y?: number | null,
): StoryMediaFrame {
  return mapStoredStoryMediaFrame(scale ?? undefined, x ?? undefined, y ?? undefined)
}

/**
 * Keep a gesture inside the cover. Scale stays about 1–3.
 * Focal point stays in 0–1, which is the range that still fills the frame.
 */
export function clampStoryMediaFrame(frame: StoryMediaFrame): StoryMediaFrame {
  if (!Number.isFinite(frame.scale) || !Number.isFinite(frame.x) || !Number.isFinite(frame.y)) {
    return { ...STORY_MEDIA_FRAME_DEFAULT }
  }
  return {
    scale: Math.min(STORY_MEDIA_SCALE_MAX, Math.max(STORY_MEDIA_SCALE_MIN, frame.scale)),
    x: Math.min(1, Math.max(0, frame.x)),
    y: Math.min(1, Math.max(0, frame.y)),
  }
}

export function zoomStoryMediaFrame(frame: StoryMediaFrame, scale: number): StoryMediaFrame {
  return clampStoryMediaFrame({ ...frame, scale })
}

/**
 * Drag the file inside the frame. Travel is the overflow at this scale, so the
 * finger cannot pull the cover off the frame. A tight axis (no overflow) stays put.
 * `image` is the file's natural pixel size. Without it, scale alone sizes the cover.
 */
export function panStoryMediaFrame(
  origin: StoryMediaFrame,
  deltaX: number,
  deltaY: number,
  frameWidth: number,
  frameHeight: number,
  image?: { width: number; height: number } | null,
): StoryMediaFrame {
  const scale = clampStoryMediaFrame(origin).scale
  let spanW = frameWidth * scale
  let spanH = frameHeight * scale
  if (
    image &&
    image.width > 0 &&
    image.height > 0 &&
    frameWidth > 0 &&
    frameHeight > 0
  ) {
    const cover = Math.max(frameWidth / image.width, frameHeight / image.height)
    spanW = image.width * cover * scale
    spanH = image.height * cover * scale
  }
  const travelX = spanW - frameWidth
  const travelY = spanH - frameHeight
  return clampStoryMediaFrame({
    scale: origin.scale,
    x: travelX > 0.5 ? origin.x - deltaX / travelX : origin.x,
    y: travelY > 0.5 ? origin.y - deltaY / travelY : origin.y,
  })
}

function frameAxisPercent(value: number): string {
  const pct = Math.round(value * 10000) / 100
  return `${pct}%`
}

/** Cover paint. Scale 1 is object-fit cover. The focal point is the zoom origin. */
export function storyMediaFrameStyle(frame: StoryMediaFrame): StoryMediaFrameStyle {
  const painted = clampStoryMediaFrame(frame)
  const x = frameAxisPercent(painted.x)
  const y = frameAxisPercent(painted.y)
  return {
    objectFit: 'cover',
    objectPosition: `${x} ${y}`,
    transform: `scale(${painted.scale})`,
    transformOrigin: `${x} ${y}`,
  }
}

/**
 * Normalize create-story background. Empty / missing → null.
 * An id outside the allowlist refuses with invalid_background.
 */
export function normalizeStoryBackground(
  raw: unknown,
):
  | { ok: true; background: StoryBackground | null }
  | { ok: false; reason: 'invalid_background' } {
  if (raw == null) return { ok: true, background: null }
  if (typeof raw !== 'string') return { ok: false, reason: 'invalid_background' }
  const value = raw.trim()
  if (!value) return { ok: true, background: null }
  if ((STORY_BACKGROUNDS as readonly string[]).includes(value)) {
    return { ok: true, background: value as StoryBackground }
  }
  return { ok: false, reason: 'invalid_background' }
}

/** Coerce a stored background column (read path). Unknown ids → null. */
export function mapStoredStoryBackground(raw: unknown): StoryBackground | null {
  const normalized = normalizeStoryBackground(raw)
  return normalized.ok ? normalized.background : null
}

/** CSS class for a color-canvas story. Empty when the story has media. */
export function storyBackgroundClass(
  background: StoryBackground | null | undefined,
): string {
  if (!background) return ''
  return `sf-social-story-bg sf-social-story-bg--${background}`
}

/** Light fills need ink lettering; dark fills keep the default paper text. */
export function storyBackgroundInk(background: StoryBackground | null | undefined): boolean {
  return background === 'paper' || background === 'grad-paper-primary'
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
 * Both empty → no track. A half pair or an unknown provider refuses.
 * The catalog id is checked again by resolveTrack (getTrack).
 */
export function readStoryMusicRequest(
  providerRaw: unknown,
  trackRaw: unknown,
):
  | { ok: true; request: { provider: MusicProviderId; trackId: string } | null }
  | { ok: false; reason: 'unknown_music' } {
  const provider = typeof providerRaw === 'string' ? providerRaw.trim() : ''
  const trackId = typeof trackRaw === 'string' ? trackRaw.trim() : ''
  if (!provider && !trackId) return { ok: true, request: null }
  if (!isMusicProviderId(provider) || !trackId) return { ok: false, reason: 'unknown_music' }
  return { ok: true, request: { provider, trackId } }
}

/** Read path. An unknown provider or a blank track id becomes no music. */
export function mapStoredStoryMusic(
  providerRaw: unknown,
  trackRaw: unknown,
  titleRaw: unknown,
  artistRaw: unknown,
): Pick<StoryRecord, 'musicProvider' | 'musicTrackId' | 'musicTitle' | 'musicArtist'> {
  const request = readStoryMusicRequest(providerRaw, trackRaw)
  if (!request.ok || !request.request) {
    return { musicProvider: null, musicTrackId: null, musicTitle: null, musicArtist: null }
  }
  return {
    musicProvider: request.request.provider,
    musicTrackId: request.request.trackId,
    musicTitle: typeof titleRaw === 'string' ? titleRaw.trim() : '',
    musicArtist: typeof artistRaw === 'string' ? artistRaw.trim() : '',
  }
}

let storyMusicStubLoopUrl: string | null = null

/**
 * Playback src for a fresh catalog preview. A vendor URL is used as returned.
 * `kind: none` (console stub) has no vendor file — a local loop lets the mute
 * control silence something. That loop is not stored and is not a Media file.
 */
export function storyMusicAudibleSrc(preview: {
  url: string
  kind: string
  provider?: string
}): string {
  const url = preview.url.trim()
  if (url) return url
  if (preview.kind !== 'none' || preview.provider !== 'console') return ''
  if (storyMusicStubLoopUrl) return storyMusicStubLoopUrl
  const sampleRate = 8000
  const samples = 4000
  const dataBytes = samples * 2
  const buffer = new ArrayBuffer(44 + dataBytes)
  const view = new DataView(buffer)
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }
  write(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  write(8, 'WAVE')
  write(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  write(36, 'data')
  view.setUint32(40, dataBytes, true)
  const pcm = new Int16Array(buffer, 44, samples)
  for (let i = 0; i < samples; i++) {
    pcm[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 7000)
  }
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i] ?? 0)
  storyMusicStubLoopUrl = `data:audio/wav;base64,${btoa(binary)}`
  return storyMusicStubLoopUrl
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
  /** Accepted friendship with the author. Required for a non-author viewer. */
  areFriends?: boolean
  /**
   * Social staff private-read. Block and hidden still deny via interact.
   * Additive; members without the grant stay friends-only.
   */
  canManagePosts?: boolean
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
 * Others need canInteract with the author and friendship (Facebook default).
 * Social staff with canManagePosts may read after the same interact gate.
 * Expired stories are hidden for everyone.
 */
export function canViewStory(
  viewerUserId: string,
  story: StoryRecord,
  ctx: {
    now: Date
    interact: CanInteractContext
    areFriends?: boolean
    canManagePosts?: boolean
  },
): boolean {
  if (isStoryExpired(story, ctx.now)) return false
  const viewer = viewerUserId.trim()
  const author = story.authorUserId.trim()
  if (!viewer || !author) return false
  if (viewer === author) return true
  if (!canInteract(viewer, author, ctx.interact)) return false
  if (ctx.canManagePosts === true) return true
  return ctx.areFriends === true
}

export type StoryReplyRefuseReason =
  | 'invalid'
  | 'empty'
  | 'self'
  | 'cannot_view'
  | 'cannot_interact'
  | 'chat_off'

export type StoryReplyDecision =
  | { ok: true; otherUserId: string; body: string }
  | { ok: false; reason: StoryReplyRefuseReason }

/**
 * Gate a story reply before the Chat door.
 * Chat off refuses. A Social comment is not a substitute.
 */
export function decideStoryReply(input: {
  actorUserId: string
  story: StoryRecord | null
  body: string
  canView: boolean
  canInteract: boolean
  chatEnabled: boolean
}): StoryReplyDecision {
  const actorUserId = input.actorUserId.trim()
  const body = input.body.trim()
  if (!actorUserId) return { ok: false, reason: 'invalid' }
  if (!body) return { ok: false, reason: 'empty' }
  if (!input.chatEnabled) return { ok: false, reason: 'chat_off' }
  if (!input.story) return { ok: false, reason: 'cannot_view' }
  const otherUserId = input.story.authorUserId.trim()
  if (!otherUserId) return { ok: false, reason: 'invalid' }
  if (actorUserId === otherUserId) return { ok: false, reason: 'self' }
  if (!input.canView) return { ok: false, reason: 'cannot_view' }
  if (!input.canInteract) return { ok: false, reason: 'cannot_interact' }
  return { ok: true, otherUserId, body }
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
    /**
     * getTrack result for the requested provider + track id.
     * Null → unknown_music. Omitted when the caller already knows the id is missing.
     */
    resolveTrack?: (provider: MusicProviderId, trackId: string) => StoryMusicSnapshot | null
  },
): StoryMutationResult {
  const authorUserId = input.authorUserId.trim()
  const mediaId = input.mediaId.trim()
  if (!authorUserId) return { ok: false, reason: 'invalid' }
  if (opts?.storiesEnabled === false) return { ok: false, reason: 'disabled' }
  if (isSocialBanned(input.authorBannedAt ?? null)) {
    return { ok: false, reason: 'banned' }
  }

  if (!mediaId) return { ok: false, reason: 'invalid_media' }

  const resolveMedia = opts?.resolveMedia
  if (!resolveMedia) return { ok: false, reason: 'unknown_media' }
  const media = resolveMedia(mediaId)
  if (!media) return { ok: false, reason: 'unknown_media' }
  const kind = classifyMediaMime(media.mimeType)
  if (kind !== 'image' && kind !== 'video') {
    return { ok: false, reason: 'invalid_media' }
  }
  const resolvedMediaId = media.mediaId
  const mimeType = media.mimeType

  const frameResult = normalizeStoryMediaFrame({
    scale: input.mediaScale,
    x: input.mediaX,
    y: input.mediaY,
  })
  if (!frameResult.ok) return frameResult

  const layersResult = normalizeStoryLayers(input.layers)
  if (!layersResult.ok) return { ok: false, reason: 'invalid_layer' }

  const effectResult = normalizeStoryEffect(input.effect)
  if (!effectResult.ok) return { ok: false, reason: 'invalid_effect' }
  const effect = effectResult.effect

  const aiLabeled = normalizeStoryAiLabeled(input.aiLabeled)

  const stickersResult = normalizeStoryStickers(input.stickers)
  if (!stickersResult.ok) return { ok: false, reason: 'invalid_sticker' }
  const stickers: StorySticker[] = []
  for (const sticker of stickersResult.stickers) {
    const resolved = opts?.resolveSticker?.(sticker.mediaId) ?? null
    if (!resolved) return { ok: false, reason: 'unknown_sticker' }
    stickers.push({ ...sticker, mediaId: resolved.mediaId })
  }

  const musicRequest = readStoryMusicRequest(input.musicProvider, input.musicTrackId)
  if (!musicRequest.ok) return musicRequest
  let musicProvider: MusicProviderId | null = null
  let musicTrackId: string | null = null
  let musicTitle: string | null = null
  let musicArtist: string | null = null
  if (musicRequest.request) {
    const resolved =
      opts?.resolveTrack?.(musicRequest.request.provider, musicRequest.request.trackId) ?? null
    const trackId = resolved?.trackId.trim() ?? ''
    if (
      !resolved ||
      resolved.provider !== musicRequest.request.provider ||
      trackId !== musicRequest.request.trackId
    ) {
      return { ok: false, reason: 'unknown_music' }
    }
    musicProvider = resolved.provider
    musicTrackId = trackId
    musicTitle = resolved.title.trim()
    musicArtist = resolved.artist.trim()
  }

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const story: StoryRecord = {
    id: newId(),
    authorUserId,
    mediaId: resolvedMediaId,
    mimeType,
    background: null,
    layers: layersResult.layers,
    effect,
    mediaScale: frameResult.frame.scale,
    mediaX: frameResult.frame.x,
    mediaY: frameResult.frame.y,
    aiLabeled,
    stickers,
    musicProvider,
    musicTrackId,
    musicTitle,
    musicArtist,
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
    if (
      !canViewStory(userId, story, {
        now,
        interact: input.interact,
        areFriends: input.areFriends,
        canManagePosts: input.canManagePosts,
      })
    ) {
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
    resolveTrack?: (provider: MusicProviderId, trackId: string) => StoryMusicSnapshot | null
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
  resolveTrack?: (provider: MusicProviderId, trackId: string) => StoryMusicSnapshot | null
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
    access?: { areFriends?: boolean; canManagePosts?: boolean },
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
        resolveTrack: opts?.resolveTrack,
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
    canView: (viewerUserId, storyId, interact, at, access) => {
      const story = bag.stories.get(storyId.trim())
      if (!story) return false
      return canViewStory(viewerUserId, story, {
        now: at ?? now(),
        interact,
        areFriends: access?.areFriends,
        canManagePosts: access?.canManagePosts,
      })
    },
  }
}
