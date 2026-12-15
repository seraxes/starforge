/**
 * product:social handles — format, reserved words, availability (pure).
 *
 * Social owns page/group handles. Do not import Profiles’ private handle list.
 * Exact match, reserved feed words, retired rows, and admin review are the
 * controls. Retired never returns to available.
 */

import { RESERVED_FEED_HANDLES, isReservedFeedHandle } from './posts'

export const SOCIAL_HANDLE_MIN = 3
export const SOCIAL_HANDLE_MAX = 48

/** Rolling publish-cap window: 7 × 24 hours (not a calendar week). */
export const PAGE_PUBLISH_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

export type SocialHandleKind = 'page' | 'group'

export type SocialHandleStatus = 'pending' | 'active' | 'retired' | 'rejected'

export type HandleAvailability = 'available' | 'taken' | 'reserved' | 'invalid'

export type SocialHandleRecord = {
  id: string
  kind: SocialHandleKind
  entityId: string
  handle: string
  status: SocialHandleStatus
  requesterUserId: string
  decidedByUserId: string | null
  decidedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

export type PagePublishEventRecord = {
  id: string
  userId: string
  pageId: string
  publishedAt: Date
}

/** UUID shape used for page ids — never claimable as a handle. */
const PAGE_ID_SHAPE_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** Letters, digits, single separators; start and end alphanumeric. */
const SOCIAL_HANDLE_RE = /^[a-z0-9](?:[a-z0-9._-]{1,46})[a-z0-9]$/

const HUNGARIAN_TRANSLIT: Record<string, string> = {
  á: 'a',
  é: 'e',
  í: 'i',
  ó: 'o',
  ö: 'o',
  ő: 'o',
  ú: 'u',
  ü: 'u',
  ű: 'u',
  // Usual Latin pairs that show up beside Hungarian names.
  ä: 'a',
  à: 'a',
  â: 'a',
  ë: 'e',
  è: 'e',
  ê: 'e',
  ï: 'i',
  î: 'i',
  ì: 'i',
  ô: 'o',
  ò: 'o',
  û: 'u',
  ù: 'u',
  ç: 'c',
  ñ: 'n',
  ß: 'ss',
}

/** Reserved feed path words — never an available Social handle. */
export const RESERVED_SOCIAL_HANDLES: ReadonlySet<string> = new Set(
  RESERVED_FEED_HANDLES as readonly string[],
)

export function isPageIdShape(raw: string): boolean {
  return PAGE_ID_SHAPE_RE.test(raw.trim())
}

/**
 * Hungarian + common Latin transliteration, then lowercase ASCII letters,
 * digits, and single separators (dot / dash / underscore).
 */
export function transliterateSocialHandleInput(raw: string): string {
  const lower = String(raw ?? '').trim().toLowerCase()
  let out = ''
  for (const ch of lower) {
    if (HUNGARIAN_TRANSLIT[ch]) {
      out += HUNGARIAN_TRANSLIT[ch]
      continue
    }
    out += ch
  }
  return out
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/[._-]{2,}/g, (m) => m[0] ?? '-')
    .replace(/^[._-]+|[._-]+$/g, '')
}

export type NormalizeSocialHandleResult =
  | { ok: true; handle: string }
  | { ok: false; availability: 'invalid' }

/**
 * Normalize a claimed handle. Id-shaped values are invalid (draft URL is the id).
 */
export function normalizeSocialHandle(raw: string): NormalizeSocialHandleResult {
  const trimmed = String(raw ?? '').trim().toLowerCase()
  if (!trimmed) return { ok: false, availability: 'invalid' }
  if (isPageIdShape(trimmed)) return { ok: false, availability: 'invalid' }

  const transliterated = transliterateSocialHandleInput(trimmed)
  if (!transliterated) return { ok: false, availability: 'invalid' }
  if (isPageIdShape(transliterated)) return { ok: false, availability: 'invalid' }
  if (
    transliterated.length < SOCIAL_HANDLE_MIN ||
    transliterated.length > SOCIAL_HANDLE_MAX
  ) {
    return { ok: false, availability: 'invalid' }
  }
  if (!SOCIAL_HANDLE_RE.test(transliterated)) {
    return { ok: false, availability: 'invalid' }
  }
  if (/[._-]{2,}/.test(transliterated)) {
    return { ok: false, availability: 'invalid' }
  }
  return { ok: true, handle: transliterated }
}

/**
 * Reserved check on the raw token (covers one-letter feed words like `p` / `g`
 * that are shorter than SOCIAL_HANDLE_MIN).
 */
export function reservedTokenAvailability(
  raw: string,
): { availability: 'reserved'; handle: string } | null {
  const key = String(raw ?? '').trim().toLowerCase()
  if (!key) return null
  if (isReservedSocialHandle(key)) return { availability: 'reserved', handle: key }
  return null
}

export function isReservedSocialHandle(handle: string): boolean {
  const key = handle.trim().toLowerCase()
  if (!key) return false
  if (RESERVED_SOCIAL_HANDLES.has(key)) return true
  return isReservedFeedHandle(key)
}

export type ExistingHandleHold = {
  status: SocialHandleStatus
  entityId: string
}

/**
 * Live + save-path availability. `retired` is always `reserved`.
 * A hold on the same entity (re-check) stays `available`.
 */
export function evaluateHandleAvailability(
  raw: string,
  opts?: {
    existing?: ExistingHandleHold | null
    forEntityId?: string
  },
): { availability: HandleAvailability; handle?: string } {
  // Reserved feed words win even when shorter than the normal handle floor.
  const reservedEarly = reservedTokenAvailability(raw)
  if (reservedEarly) return reservedEarly

  const normalized = normalizeSocialHandle(raw)
  if (!normalized.ok) return { availability: 'invalid' }

  const handle = normalized.handle
  if (isReservedSocialHandle(handle)) {
    return { availability: 'reserved', handle }
  }

  const existing = opts?.existing ?? null
  if (!existing) return { availability: 'available', handle }

  if (existing.status === 'retired') {
    return { availability: 'reserved', handle }
  }

  if (existing.status === 'pending' || existing.status === 'active') {
    const forEntity = opts?.forEntityId?.trim()
    if (forEntity && existing.entityId === forEntity) {
      return { availability: 'available', handle }
    }
    return { availability: 'taken', handle }
  }

  // rejected (and any other released status) does not hold the value
  return { availability: 'available', handle }
}

/**
 * Migration / backfill guard: skip empty slugs and id-shaped draft addresses.
 */
export function shouldBackfillPageHandle(slug: string, pageId: string): boolean {
  const s = slug.trim().toLowerCase()
  if (!s) return false
  if (isPageIdShape(s)) return false
  if (isPageIdShape(pageId) && s === pageId.trim().toLowerCase()) return false
  return true
}

/** Directory / social-pages particle listing gate. Drafts never list. */
export function pagePassesDiscoveryGate(page: {
  status: string
  discoveryExempt: boolean
  avatarMediaId: string | null | undefined
  description: string
}): boolean {
  if (page.status !== 'active') return false
  if (page.discoveryExempt) return true
  const avatar = page.avatarMediaId?.trim()
  const description = page.description.trim()
  return Boolean(avatar) && Boolean(description)
}

/**
 * `/feed/pages` for one viewer. Public rows use the discovery gate.
 * The owner also sees their own active pages before avatar and description.
 */
export function pageVisibleOnDirectory(
  page: {
    status: string
    discoveryExempt: boolean
    avatarMediaId: string | null | undefined
    description: string
    ownerUserId?: string | null
  },
  viewerUserId?: string | null,
): boolean {
  if (pagePassesDiscoveryGate(page)) return true
  const viewer = viewerUserId?.trim()
  if (!viewer || page.status !== 'active') return false
  return page.ownerUserId === viewer
}

/** Default handle-change cool-down (≈ 1 month). */
export const PAGE_HANDLE_CHANGE_INTERVAL_DAYS_DEFAULT = 30
export const PAGE_HANDLE_CHANGE_INTERVAL_DAYS_MIN = 0
export const PAGE_HANDLE_CHANGE_INTERVAL_DAYS_MAX = 365

/** Pending handle requests per user (0 = no cap). */
export const PAGE_HANDLE_PENDING_PER_USER_DEFAULT = 3
export const PAGE_HANDLE_PENDING_PER_USER_MIN = 0
export const PAGE_HANDLE_PENDING_PER_USER_MAX = 50

export const PAGE_HANDLE_APPROVAL_MODES = ['auto', 'review'] as const
export type PageHandleApprovalMode = (typeof PAGE_HANDLE_APPROVAL_MODES)[number]

export type PageHandleClaimRefuseReason =
  | 'invalid'
  | 'not_found'
  | 'not_owner'
  | 'not_active'
  | 'taken'
  | 'reserved'
  | 'pending_cap'
  | 'change_too_soon'
  | 'already_pending'
  | 'no_pending'

export type DecideClaimPageHandleInput = {
  pageId: string
  actorUserId: string
  handle: string
}

export type DecideClaimPageHandleOpts = {
  now?: Date
  newId?: () => string
  staffOverride?: boolean
  approvalMode?: PageHandleApprovalMode
  /** Other hold on this normalized handle (any entity). */
  existingHold?: ExistingHandleHold | null
  /** Current active handle for this page, if any. */
  activeHandle?: string | null
  /** Current pending row for this page, if any. */
  pendingForPage?: SocialHandleRecord | null
  pendingCountForUser?: number
  pendingCap?: number
  handleChangedAt?: Date | null
  changeIntervalDays?: number
}

export type DecideClaimPageHandleResult =
  | {
      ok: true
      mode: 'auto'
      handle: string
      /** New active row to insert. */
      active: SocialHandleRecord
      /** Prior active handle value to flip to retired in place (same row id). */
      retireHandle: string | null
      pageSlug: string
      handleChangedAt: Date
      alreadyActive?: boolean
    }
  | {
      ok: true
      mode: 'review'
      handle: string
      pending: SocialHandleRecord
    }
  | { ok: false; reason: PageHandleClaimRefuseReason; availability?: HandleAvailability }

/**
 * Member claim / change a page handle. Auto writes active (+ retires prior).
 * Review inserts one pending hold. Id-shaped values stay invalid; the id URL
 * is never stored as a retired handle.
 */
export function decideClaimPageHandle(
  page: {
    id: string
    ownerUserId: string
    status: string
    handleChangedAt: Date | null
  } | null,
  input: DecideClaimPageHandleInput,
  opts?: DecideClaimPageHandleOpts,
): DecideClaimPageHandleResult {
  if (!page) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  const pageId = input.pageId.trim()
  if (!actor || !pageId || page.id.trim() !== pageId) {
    return { ok: false, reason: 'invalid' }
  }
  if (!opts?.staffOverride && page.ownerUserId !== actor) {
    return { ok: false, reason: 'not_owner' }
  }
  if (page.status !== 'active') return { ok: false, reason: 'not_active' }

  const availability = evaluateHandleAvailability(input.handle, {
    existing: opts?.existingHold ?? null,
    forEntityId: page.id,
  })
  if (availability.availability === 'invalid' || !availability.handle) {
    return { ok: false, reason: 'invalid', availability: 'invalid' }
  }
  if (availability.availability === 'taken') {
    return { ok: false, reason: 'taken', availability: 'taken' }
  }
  if (availability.availability === 'reserved') {
    return { ok: false, reason: 'reserved', availability: 'reserved' }
  }

  const handle = availability.handle
  const activeHandle = opts?.activeHandle?.trim().toLowerCase() || null
  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const mode: PageHandleApprovalMode =
    opts?.approvalMode === 'review' ? 'review' : 'auto'

  if (activeHandle && activeHandle === handle) {
    if (mode === 'review') {
      return { ok: false, reason: 'invalid' }
    }
    return {
      ok: true,
      mode: 'auto',
      handle,
      active: {
        id: newId(),
        kind: 'page',
        entityId: page.id,
        handle,
        status: 'active',
        requesterUserId: actor,
        decidedByUserId: actor,
        decidedAt: now,
        createdAt: now,
        updatedAt: now,
      },
      retireHandle: null,
      pageSlug: handle,
      handleChangedAt: page.handleChangedAt ?? now,
      alreadyActive: true,
    }
  }

  const changing = Boolean(activeHandle)
  if (changing) {
    const intervalDays =
      typeof opts?.changeIntervalDays === 'number' &&
      Number.isInteger(opts.changeIntervalDays) &&
      opts.changeIntervalDays >= 0
        ? opts.changeIntervalDays
        : PAGE_HANDLE_CHANGE_INTERVAL_DAYS_DEFAULT
    const changedAt = opts?.handleChangedAt ?? page.handleChangedAt
    if (changedAt && intervalDays > 0) {
      const elapsedMs = now.getTime() - changedAt.getTime()
      const needMs = intervalDays * 24 * 60 * 60 * 1000
      if (elapsedMs < needMs) {
        return { ok: false, reason: 'change_too_soon' }
      }
    }
  }

  if (mode === 'review') {
    const pending = opts?.pendingForPage ?? null
    if (pending && pending.status === 'pending') {
      return { ok: false, reason: 'already_pending' }
    }
    const pendingCap = opts?.pendingCap
    const pendingCount = opts?.pendingCountForUser ?? 0
    if (
      typeof pendingCap === 'number' &&
      Number.isInteger(pendingCap) &&
      pendingCap > 0 &&
      pendingCount >= pendingCap
    ) {
      return { ok: false, reason: 'pending_cap' }
    }
    return {
      ok: true,
      mode: 'review',
      handle,
      pending: {
        id: newId(),
        kind: 'page',
        entityId: page.id,
        handle,
        status: 'pending',
        requesterUserId: actor,
        decidedByUserId: null,
        decidedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    }
  }

  return {
    ok: true,
    mode: 'auto',
    handle,
    active: {
      id: newId(),
      kind: 'page',
      entityId: page.id,
      handle,
      status: 'active',
      requesterUserId: actor,
      decidedByUserId: actor,
      decidedAt: now,
      createdAt: now,
      updatedAt: now,
    },
    retireHandle: activeHandle,
    pageSlug: handle,
    handleChangedAt: now,
  }
}

export type DecideCancelPageHandlePendingResult =
  | { ok: true; pending: SocialHandleRecord }
  | { ok: false; reason: PageHandleClaimRefuseReason }

/** Owner cancels a pending handle request — releases the hold (row → rejected). */
export function decideCancelPageHandlePending(
  page: { id: string; ownerUserId: string } | null,
  pending: SocialHandleRecord | null,
  actorUserId: string,
  opts?: { now?: Date; staffOverride?: boolean },
): DecideCancelPageHandlePendingResult {
  if (!page) return { ok: false, reason: 'not_found' }
  const actor = actorUserId.trim()
  if (!actor) return { ok: false, reason: 'invalid' }
  if (!opts?.staffOverride && page.ownerUserId !== actor) {
    return { ok: false, reason: 'not_owner' }
  }
  if (!pending || pending.status !== 'pending' || pending.entityId !== page.id) {
    return { ok: false, reason: 'no_pending' }
  }
  const now = opts?.now ?? new Date()
  return {
    ok: true,
    pending: {
      ...pending,
      status: 'rejected',
      decidedByUserId: actor,
      decidedAt: now,
      updatedAt: now,
    },
  }
}

export type DecideApprovePageHandleResult =
  | {
      ok: true
      handle: string
      /** Pending row flipped to active in place. */
      active: SocialHandleRecord
      /** Prior active handle value to flip to retired (same row). */
      retireHandle: string | null
      pageSlug: string
      handleChangedAt: Date
    }
  | { ok: false; reason: PageHandleClaimRefuseReason; availability?: HandleAvailability }

/**
 * Staff approve a pending page handle. Re-checks taken/reserved inside the
 * caller transaction. Staff-only (no member path).
 */
export function decideApprovePageHandle(
  page: {
    id: string
    status: string
    handleChangedAt: Date | null
  } | null,
  pending: SocialHandleRecord | null,
  actorUserId: string,
  opts?: {
    now?: Date
    /** Other hold on this normalized handle (any entity). */
    existingHold?: ExistingHandleHold | null
    /** Current active handle for this page, if any. */
    activeHandle?: string | null
  },
): DecideApprovePageHandleResult {
  if (!page) return { ok: false, reason: 'not_found' }
  const actor = actorUserId.trim()
  if (!actor) return { ok: false, reason: 'invalid' }
  if (page.status !== 'active') return { ok: false, reason: 'not_active' }
  if (!pending || pending.status !== 'pending' || pending.entityId !== page.id) {
    return { ok: false, reason: 'no_pending' }
  }

  const availability = evaluateHandleAvailability(pending.handle, {
    existing: opts?.existingHold ?? {
      status: pending.status,
      entityId: pending.entityId,
    },
    forEntityId: page.id,
  })
  if (availability.availability === 'invalid' || !availability.handle) {
    return { ok: false, reason: 'invalid', availability: 'invalid' }
  }
  if (availability.availability === 'taken') {
    return { ok: false, reason: 'taken', availability: 'taken' }
  }
  if (availability.availability === 'reserved') {
    return { ok: false, reason: 'reserved', availability: 'reserved' }
  }

  const handle = availability.handle
  const now = opts?.now ?? new Date()
  const activeHandle = opts?.activeHandle?.trim().toLowerCase() || null
  const retireHandle =
    activeHandle && activeHandle !== handle ? activeHandle : null

  return {
    ok: true,
    handle,
    active: {
      ...pending,
      handle,
      status: 'active',
      decidedByUserId: actor,
      decidedAt: now,
      updatedAt: now,
    },
    retireHandle,
    pageSlug: handle,
    handleChangedAt: now,
  }
}

export type DecideRejectPageHandleResult =
  | { ok: true; pending: SocialHandleRecord }
  | { ok: false; reason: PageHandleClaimRefuseReason }

/**
 * Staff reject a pending page handle — releases the hold (row → rejected).
 * Staff-only (no member path).
 */
export function decideRejectPageHandle(
  page: { id: string } | null,
  pending: SocialHandleRecord | null,
  actorUserId: string,
  opts?: { now?: Date },
): DecideRejectPageHandleResult {
  if (!page) return { ok: false, reason: 'not_found' }
  const actor = actorUserId.trim()
  if (!actor) return { ok: false, reason: 'invalid' }
  if (!pending || pending.status !== 'pending' || pending.entityId !== page.id) {
    return { ok: false, reason: 'no_pending' }
  }
  const now = opts?.now ?? new Date()
  return {
    ok: true,
    pending: {
      ...pending,
      status: 'rejected',
      decidedByUserId: actor,
      decidedAt: now,
      updatedAt: now,
    },
  }
}

/** True when handleChangedAt is old enough for another claim. */
export function pageHandleChangeAllowed(
  handleChangedAt: Date | null | undefined,
  intervalDays: number,
  now: Date = new Date(),
): boolean {
  if (!handleChangedAt) return true
  if (!Number.isInteger(intervalDays) || intervalDays <= 0) return true
  const needMs = intervalDays * 24 * 60 * 60 * 1000
  return now.getTime() - handleChangedAt.getTime() >= needMs
}

/**
 * Count publish-ledger rows in the rolling window.
 * Page deletion does not remove events — orphan pageIds still count.
 */
export function countRecentPagePublishEvents(
  events: readonly PagePublishEventRecord[],
  userId: string,
  now: Date,
  windowMs: number = PAGE_PUBLISH_WINDOW_MS,
): number {
  const uid = userId.trim()
  if (!uid) return 0
  const cutoff = now.getTime() - windowMs
  let n = 0
  for (const row of events) {
    if (row.userId !== uid) continue
    if (row.publishedAt.getTime() > cutoff) n += 1
  }
  return n
}
