/**
 * Organizer membership books — decide, count, and quote helpers.
 * Pure so unit tests do not need a database.
 *
 * A game is a checked-in registration on a matching event.
 * A visit is a checked-in registration at a matching field or avenue.
 * Cancelled, no-show, and registration without check-in do not count.
 * One book discount applies: the best matching rule. Books do not stack.
 * Payments coupons stay at checkout — never inside quoteTierMajor.
 */

import { decideViewerMayEditEvent } from './edit-access'
import type { PriceAdjustMode } from './price-rules'

export const MEMBERSHIP_RULE_KINDS = [
  'all',
  'categories',
  'fields',
  'avenues',
  'game_count',
  'avenue_visits',
] as const

export type MembershipRuleKind = (typeof MEMBERSHIP_RULE_KINDS)[number]

export type MembershipCountBand = {
  threshold: number
  mode: PriceAdjustMode
  value: number
}

export type MembershipBookDiscount = {
  mode: PriceAdjustMode
  /** Positive major units off, or percent points off. */
  value: number
}

export type MembershipBookRecord = {
  id: string
  organizerUserId: string
  title: string
  published: boolean
}

export type MembershipRuleRecord = {
  id: string
  bookId: string
  kind: MembershipRuleKind
  scopeIds: string[]
  mode: PriceAdjustMode
  value: number
  bands: MembershipCountBand[]
}

export type MembershipQuoteEvent = {
  organizerUserId: string
  categoryId: string
  venueId: string
  venueKind: string
}

export type MembershipAttendanceRow = {
  userId: string
  status: string
  checkedInAt: Date | string | null
  organizerUserId: string
  categoryId: string
  venueId: string
  venueKind: string
}

export type MembershipBuyerProgress = {
  games: number
  visitsByVenueId: Record<string, number>
}

function trimId(raw: string | null | undefined): string {
  return String(raw ?? '').trim()
}

function asInt(n: number): number {
  return Math.trunc(n)
}

export function isMembershipRuleKind(value: unknown): value is MembershipRuleKind {
  return (
    typeof value === 'string' &&
    (MEMBERSHIP_RULE_KINDS as readonly string[]).includes(value)
  )
}

export function parseMembershipRuleKind(raw: unknown): MembershipRuleKind | null {
  return isMembershipRuleKind(raw) ? raw : null
}

export function parseMembershipDiscountMode(raw: unknown): PriceAdjustMode {
  return String(raw ?? '').trim() === 'percent' ? 'percent' : 'amount'
}

/** Discount magnitude. Negative input is stored as 0. */
export function parseMembershipDiscountValue(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim())
  if (!Number.isFinite(n)) return 0
  return Math.max(0, asInt(n))
}

export function parseMembershipScopeIds(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    const seen = new Set<string>()
    const out: string[] = []
    for (const item of raw) {
      const id = trimId(String(item ?? ''))
      if (!id || seen.has(id)) continue
      seen.add(id)
      out.push(id)
    }
    return out
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return []
    try {
      return parseMembershipScopeIds(JSON.parse(trimmed) as unknown)
    } catch {
      return trimmed
        .split(/[,|\s]+/)
        .map((id) => id.trim())
        .filter(Boolean)
    }
  }
  return []
}

export function parseMembershipCountBands(raw: unknown): MembershipCountBand[] {
  let source: unknown = raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return []
    try {
      source = JSON.parse(trimmed) as unknown
    } catch {
      return []
    }
  }
  if (!Array.isArray(source)) return []
  const bands: MembershipCountBand[] = []
  for (const item of source) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const row = item as Record<string, unknown>
    const thresholdRaw =
      typeof row.threshold === 'number' ? row.threshold : Number(String(row.threshold ?? ''))
    if (!Number.isFinite(thresholdRaw) || thresholdRaw < 0) continue
    const value = parseMembershipDiscountValue(row.value)
    if (value <= 0) continue
    bands.push({
      threshold: Math.floor(thresholdRaw),
      mode: parseMembershipDiscountMode(row.mode),
      value,
    })
  }
  return bands
}

export function membershipRuleKindLabel(kind: MembershipRuleKind): string {
  if (kind === 'categories') return 'Chosen categories'
  if (kind === 'fields') return 'Chosen fields'
  if (kind === 'avenues') return 'Chosen avenues'
  if (kind === 'game_count') return 'Game count'
  if (kind === 'avenue_visits') return 'Avenue visits'
  return 'All events'
}

/** Create / edit books: staff, or the organizer with `events.manage`. Managers do not. */
export function decideViewerMayEditMembershipBook(input: {
  isStaff: boolean
  viewerUserId: string | null | undefined
  organizerUserId: string | null | undefined
  hasEventsManage: boolean
}): boolean {
  if (input.isStaff) return true
  const viewerUserId = trimId(input.viewerUserId)
  const organizerUserId = trimId(input.organizerUserId)
  if (!viewerUserId || !organizerUserId) return false
  if (viewerUserId !== organizerUserId) return false
  return Boolean(input.hasEventsManage)
}

export function decideViewerMayCreateMembershipBook(input: {
  isStaff: boolean
  hasEventsManage: boolean
}): boolean {
  return Boolean(input.isStaff || input.hasEventsManage)
}

/**
 * Counted attendance: checked in, not cancelled, not no-show.
 * Registration without check-in does not count.
 */
export function registrationCountsAsAttendance(row: {
  status: string | null | undefined
  checkedInAt: Date | string | null | undefined
}): boolean {
  if (row.checkedInAt == null || row.checkedInAt === '') return false
  if (row.checkedInAt instanceof Date && Number.isNaN(row.checkedInAt.getTime())) {
    return false
  }
  const status = String(row.status ?? '')
    .trim()
    .toLowerCase()
  if (status === 'cancelled' || status === 'no_show' || status === 'no-show') {
    return false
  }
  return true
}

export function venueKindIsVisitPlace(kind: string | null | undefined): boolean {
  const value = String(kind ?? '').trim()
  return value === 'field' || value === 'avenue'
}

/** Games and visits for one buyer against one organizer. */
export function countBuyerProgressForOrganizer(
  rows: readonly MembershipAttendanceRow[],
  input: { userId: string; organizerUserId: string },
): MembershipBuyerProgress {
  const userId = trimId(input.userId)
  const organizerUserId = trimId(input.organizerUserId)
  const visitsByVenueId: Record<string, number> = {}
  let games = 0
  if (!userId || !organizerUserId) return { games: 0, visitsByVenueId }
  for (const row of rows) {
    if (trimId(row.userId) !== userId) continue
    if (trimId(row.organizerUserId) !== organizerUserId) continue
    if (!registrationCountsAsAttendance(row)) continue
    games += 1
    const venueId = trimId(row.venueId)
    if (venueId && venueKindIsVisitPlace(row.venueKind)) {
      visitsByVenueId[venueId] = (visitsByVenueId[venueId] ?? 0) + 1
    }
  }
  return { games, visitsByVenueId }
}

export function buyerHasMembershipProgress(progress: MembershipBuyerProgress): boolean {
  if (progress.games > 0) return true
  return Object.values(progress.visitsByVenueId).some((n) => n > 0)
}

function highestMatchingBand(
  bands: readonly MembershipCountBand[],
  count: number,
): MembershipCountBand | null {
  let best: MembershipCountBand | null = null
  for (const band of bands) {
    if (count < band.threshold) continue
    if (!best || band.threshold >= best.threshold) best = band
  }
  return best
}

function visitsToVenues(
  progress: MembershipBuyerProgress,
  venueIds: readonly string[],
): number {
  let total = 0
  for (const id of venueIds) {
    total += progress.visitsByVenueId[trimId(id)] ?? 0
  }
  return total
}

/** Discount this rule grants for the buyer and event, or null when it does not match. */
export function matchMembershipRuleDiscount(input: {
  rule: MembershipRuleRecord
  book: MembershipBookRecord
  event: MembershipQuoteEvent
  progress: MembershipBuyerProgress
}): MembershipBookDiscount | null {
  if (!input.book.published) return null
  const bookOrganizer = trimId(input.book.organizerUserId)
  const eventOrganizer = trimId(input.event.organizerUserId)
  if (!bookOrganizer || bookOrganizer !== eventOrganizer) return null

  const kind = input.rule.kind
  const scope = input.rule.scopeIds.map((id) => trimId(id)).filter(Boolean)
  const venueId = trimId(input.event.venueId)
  const venueKind = String(input.event.venueKind ?? '').trim()
  const categoryId = trimId(input.event.categoryId)

  if (kind === 'all') {
    if (input.rule.value <= 0) return null
    return { mode: input.rule.mode, value: input.rule.value }
  }
  if (kind === 'categories') {
    if (!categoryId || !scope.includes(categoryId) || input.rule.value <= 0) return null
    return { mode: input.rule.mode, value: input.rule.value }
  }
  if (kind === 'fields') {
    if (venueKind !== 'field' || !venueId || !scope.includes(venueId) || input.rule.value <= 0) {
      return null
    }
    return { mode: input.rule.mode, value: input.rule.value }
  }
  if (kind === 'avenues') {
    if (
      venueKind !== 'avenue' ||
      !venueId ||
      !scope.includes(venueId) ||
      input.rule.value <= 0
    ) {
      return null
    }
    return { mode: input.rule.mode, value: input.rule.value }
  }
  if (kind === 'game_count') {
    const band = highestMatchingBand(input.rule.bands, input.progress.games)
    if (!band) return null
    return { mode: band.mode, value: band.value }
  }
  if (kind === 'avenue_visits') {
    if (venueKind !== 'avenue' || !venueId || !scope.includes(venueId)) return null
    const visits = visitsToVenues(input.progress, scope)
    const band = highestMatchingBand(input.rule.bands, visits)
    if (!band) return null
    return { mode: band.mode, value: band.value }
  }
  return null
}

/**
 * Apply one book discount to the price in effect.
 * Percent is of that price. Amount subtracts major units. Floor is 0.
 */
export function applyMembershipBookDiscount(
  priceInEffect: number,
  discount: MembershipBookDiscount | null | undefined,
): number {
  const base = Number.isFinite(priceInEffect) ? asInt(priceInEffect) : 0
  if (!discount || discount.value <= 0) return Math.max(0, base)
  let next = base
  if (discount.mode === 'percent') {
    next = base - asInt((base * discount.value) / 100)
  } else {
    next = base - asInt(discount.value)
  }
  return Math.max(0, next)
}

export type MembershipBookWithRules = {
  book: MembershipBookRecord
  rules: readonly MembershipRuleRecord[]
}

/**
 * Best matching published rule for this buyer and event.
 * A stranger’s book (another organizer) does not apply.
 * Unpublished books do not discount. Books do not stack.
 */
export function bestMembershipBookDiscount(input: {
  books: readonly MembershipBookWithRules[]
  event: MembershipQuoteEvent
  progress: MembershipBuyerProgress
  priceInEffect: number
}): MembershipBookDiscount | null {
  let best: MembershipBookDiscount | null = null
  let bestPrice = applyMembershipBookDiscount(input.priceInEffect, null)
  for (const entry of input.books) {
    if (!entry.book.published) continue
    if (trimId(entry.book.organizerUserId) !== trimId(input.event.organizerUserId)) {
      continue
    }
    for (const rule of entry.rules) {
      const discount = matchMembershipRuleDiscount({
        rule,
        book: entry.book,
        event: input.event,
        progress: input.progress,
      })
      if (!discount) continue
      const nextPrice = applyMembershipBookDiscount(input.priceInEffect, discount)
      if (!best || nextPrice < bestPrice) {
        best = discount
        bestPrice = nextPrice
      }
    }
  }
  return best
}

export function membershipRuleFromForm(formData: {
  get(name: string): FormDataEntryValue | null
  getAll?(name: string): FormDataEntryValue[]
}):
  | {
      kind: MembershipRuleKind
      scopeIds: string[]
      mode: PriceAdjustMode
      value: number
      bands: MembershipCountBand[]
    }
  | { error: string } {
  const kind = parseMembershipRuleKind(formData.get('kind'))
  if (!kind) return { error: 'Choose a rule kind.' }
  const scopeFromAll =
    typeof formData.getAll === 'function'
      ? formData.getAll('scopeIds').map((value) => String(value ?? '').trim())
      : []
  const scopeIds =
    scopeFromAll.filter(Boolean).length > 0
      ? parseMembershipScopeIds(scopeFromAll)
      : parseMembershipScopeIds(formData.get('scopeIdsJson'))
  const mode = parseMembershipDiscountMode(formData.get('mode'))
  const value = parseMembershipDiscountValue(formData.get('value'))
  const bands = parseMembershipCountBands(formData.get('bandsJson'))

  if (kind === 'categories' || kind === 'fields' || kind === 'avenues') {
    if (scopeIds.length === 0) return { error: 'Choose at least one scope.' }
    if (value <= 0) return { error: 'Enter an amount or percent off.' }
    return { kind, scopeIds, mode, value, bands: [] }
  }
  if (kind === 'all') {
    if (value <= 0) return { error: 'Enter an amount or percent off.' }
    return { kind, scopeIds: [], mode, value, bands: [] }
  }
  if (kind === 'avenue_visits' && scopeIds.length === 0) {
    return { error: 'Choose at least one avenue.' }
  }
  if (bands.length === 0) return { error: 'Add at least one count band.' }
  return { kind, scopeIds: kind === 'avenue_visits' ? scopeIds : [], mode, value: 0, bands }
}

export type MembershipLevelRecord = {
  id: string
  bookId: string
  threshold: number
  badgeTitle: string
  badgeMediaId: string
}

export type MembershipAwardRecord = {
  id: string
  userId: string
  bookId: string
  levelId: string
  awardedAt: string
}

export type MembershipAwardPlan = {
  userId: string
  bookId: string
  levelId: string
}

export type MembershipEarnedBadge = {
  bookId: string
  levelId: string
  badgeTitle: string
  badgeMediaId: string
  threshold: number
}

/** Level threshold is counted games. Negative / empty input stores as 1. */
export function parseMembershipLevelThreshold(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim())
  if (!Number.isFinite(n)) return 1
  return Math.max(1, Math.floor(n))
}

export function parseMembershipBadgeTitle(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .slice(0, 80)
}

export function parseMembershipBadgeMediaId(raw: unknown): string {
  return trimId(String(raw ?? ''))
}

export function membershipLevelFromForm(formData: {
  get(name: string): FormDataEntryValue | null
}):
  | { threshold: number; badgeTitle: string; badgeMediaId: string }
  | { error: string } {
  const badgeTitle = parseMembershipBadgeTitle(formData.get('badgeTitle'))
  if (!badgeTitle) return { error: 'Badge title is required.' }
  const threshold = parseMembershipLevelThreshold(formData.get('threshold'))
  const badgeMediaId = parseMembershipBadgeMediaId(formData.get('badgeMediaId'))
  return { threshold, badgeTitle, badgeMediaId }
}

/**
 * Award write follows the same gate as check-in: staff, organizer, or
 * standing-team manager. A stranger cannot award.
 */
export function decideViewerMayAwardMembershipLevel(input: {
  isStaff: boolean
  viewerUserId: string | null | undefined
  organizerUserId: string | null | undefined
  standingManagerIds: readonly string[]
}): boolean {
  return decideViewerMayEditEvent(input)
}

/** Levels whose threshold the counted games have reached. */
export function levelsReachedByGames(
  levels: readonly MembershipLevelRecord[],
  games: number,
): MembershipLevelRecord[] {
  const count = Number.isFinite(games) ? Math.max(0, Math.floor(games)) : 0
  return levels
    .filter((level) => count >= level.threshold)
    .slice()
    .sort((a, b) => a.threshold - b.threshold || a.id.localeCompare(b.id))
}

/** Highest reached level, or null when none. */
export function currentMembershipLevel(
  levels: readonly MembershipLevelRecord[],
  games: number,
): MembershipLevelRecord | null {
  const reached = levelsReachedByGames(levels, games)
  return reached.length > 0 ? reached[reached.length - 1]! : null
}

/**
 * Awards still missing after progress crosses a threshold.
 * Unpublished books award nothing. An existing award is not planned again.
 */
export function planMembershipAwards(input: {
  userId: string
  book: MembershipBookRecord
  levels: readonly MembershipLevelRecord[]
  games: number
  existingLevelIds: readonly string[]
}): MembershipAwardPlan[] {
  const userId = trimId(input.userId)
  if (!userId || !input.book.published) return []
  const existing = new Set(
    input.existingLevelIds.map((id) => trimId(id)).filter(Boolean),
  )
  const out: MembershipAwardPlan[] = []
  for (const level of levelsReachedByGames(input.levels, input.games)) {
    if (trimId(level.bookId) !== trimId(input.book.id)) continue
    if (existing.has(level.id)) continue
    out.push({ userId, bookId: input.book.id, levelId: level.id })
  }
  return out
}

/** Highest awarded level for display, using stored awards. */
export function highestAwardedMembershipLevel(
  levels: readonly MembershipLevelRecord[],
  awards: readonly MembershipAwardRecord[],
): MembershipLevelRecord | null {
  const awarded = new Set(awards.map((award) => trimId(award.levelId)).filter(Boolean))
  let best: MembershipLevelRecord | null = null
  for (const level of levels) {
    if (!awarded.has(level.id)) continue
    if (
      !best ||
      level.threshold > best.threshold ||
      (level.threshold === best.threshold && level.id > best.id)
    ) {
      best = level
    }
  }
  return best
}

export function earnedBadgesFromAwards(input: {
  levels: readonly MembershipLevelRecord[]
  awards: readonly MembershipAwardRecord[]
  bookId?: string
}): MembershipEarnedBadge[] {
  const bookId = trimId(input.bookId)
  const levelById = new Map(input.levels.map((level) => [level.id, level]))
  const out: MembershipEarnedBadge[] = []
  const seen = new Set<string>()
  for (const award of input.awards) {
    if (bookId && trimId(award.bookId) !== bookId) continue
    const level = levelById.get(award.levelId)
    if (!level) continue
    if (seen.has(level.id)) continue
    seen.add(level.id)
    out.push({
      bookId: level.bookId,
      levelId: level.id,
      badgeTitle: level.badgeTitle,
      badgeMediaId: level.badgeMediaId,
      threshold: level.threshold,
    })
  }
  return out.sort((a, b) => a.threshold - b.threshold || a.levelId.localeCompare(b.levelId))
}
