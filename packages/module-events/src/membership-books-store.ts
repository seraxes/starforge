/**
 * Membership book persistence and checkout discount resolve.
 * Counts come from registrations and check-in. Coupons stay in Payments.
 */

import 'server-only'

import { asc, eq, inArray } from 'drizzle-orm'

import { db } from '@/core/db'
import {
  sfEventMembershipAwards,
  sfEventMembershipBooks,
  sfEventMembershipLevels,
  sfEventMembershipRules,
  sfEventRegistrations,
  sfEvents,
  sfVenues,
} from '@/modules/events/schema'

import {
  bestMembershipBookDiscount,
  buyerHasMembershipProgress,
  countBuyerProgressForOrganizer,
  earnedBadgesFromAwards,
  parseMembershipBadgeMediaId,
  parseMembershipBadgeTitle,
  parseMembershipCountBands,
  parseMembershipDiscountMode,
  parseMembershipDiscountValue,
  parseMembershipLevelThreshold,
  parseMembershipRuleKind,
  parseMembershipScopeIds,
  planMembershipAwards,
  type MembershipAttendanceRow,
  type MembershipAwardRecord,
  type MembershipBookDiscount,
  type MembershipBookRecord,
  type MembershipBookWithRules,
  type MembershipBuyerProgress,
  type MembershipEarnedBadge,
  type MembershipLevelRecord,
  type MembershipQuoteEvent,
  type MembershipRuleKind,
  type MembershipRuleRecord,
} from './membership-books'
import type { PriceAdjustMode } from './price-rules'

function tableMissingMessage(error: unknown, table: string): string | null {
  const msg = error instanceof Error ? error.message : String(error)
  if (msg.includes(table) || /does not exist|relation/i.test(msg)) {
    return `${table} missing — run npm run db:migrate (or db:core:push).`
  }
  return null
}

function mapBook(row: typeof sfEventMembershipBooks.$inferSelect): MembershipBookRecord {
  return {
    id: row.id,
    organizerUserId: (row.organizerUserId || '').trim(),
    title: (row.title || '').trim() || 'Untitled book',
    published: Boolean(row.published),
  }
}

function mapRule(row: typeof sfEventMembershipRules.$inferSelect): MembershipRuleRecord | null {
  const kind = parseMembershipRuleKind(row.kind)
  if (!kind) return null
  return {
    id: row.id,
    bookId: row.bookId,
    kind,
    scopeIds: parseMembershipScopeIds(row.scopeIds),
    mode: parseMembershipDiscountMode(row.mode),
    value: parseMembershipDiscountValue(row.value),
    bands: parseMembershipCountBands(row.bands),
  }
}

export async function findMembershipBookById(
  id: string,
): Promise<MembershipBookRecord | null> {
  const trimmed = id.trim()
  if (!trimmed) return null
  try {
    const [row] = await db
      .select()
      .from(sfEventMembershipBooks)
      .where(eq(sfEventMembershipBooks.id, trimmed))
      .limit(1)
    return row ? mapBook(row) : null
  } catch {
    return null
  }
}

export async function listMembershipBooksForOrganizer(
  organizerUserId: string,
): Promise<MembershipBookRecord[]> {
  const owner = organizerUserId.trim()
  if (!owner) return []
  try {
    const rows = await db
      .select()
      .from(sfEventMembershipBooks)
      .where(eq(sfEventMembershipBooks.organizerUserId, owner))
      .orderBy(asc(sfEventMembershipBooks.title), asc(sfEventMembershipBooks.id))
    return rows.map(mapBook)
  } catch {
    return []
  }
}

export async function listAllMembershipBooks(): Promise<MembershipBookRecord[]> {
  try {
    const rows = await db
      .select()
      .from(sfEventMembershipBooks)
      .orderBy(asc(sfEventMembershipBooks.title), asc(sfEventMembershipBooks.id))
    return rows.map(mapBook)
  } catch {
    return []
  }
}

export async function listPublishedMembershipBooks(): Promise<MembershipBookRecord[]> {
  try {
    const rows = await db
      .select()
      .from(sfEventMembershipBooks)
      .where(eq(sfEventMembershipBooks.published, true))
      .orderBy(asc(sfEventMembershipBooks.title), asc(sfEventMembershipBooks.id))
    return rows.map(mapBook)
  } catch {
    return []
  }
}

export async function listMembershipRulesForBook(
  bookId: string,
): Promise<MembershipRuleRecord[]> {
  const id = bookId.trim()
  if (!id) return []
  try {
    const rows = await db
      .select()
      .from(sfEventMembershipRules)
      .where(eq(sfEventMembershipRules.bookId, id))
      .orderBy(asc(sfEventMembershipRules.createdAt), asc(sfEventMembershipRules.id))
    return rows.map(mapRule).filter((row): row is MembershipRuleRecord => Boolean(row))
  } catch {
    return []
  }
}

export async function listMembershipRulesForBooks(
  bookIds: readonly string[],
): Promise<MembershipRuleRecord[]> {
  const ids = [...new Set(bookIds.map((id) => id.trim()).filter(Boolean))]
  if (ids.length === 0) return []
  try {
    const rows = await db
      .select()
      .from(sfEventMembershipRules)
      .where(inArray(sfEventMembershipRules.bookId, ids))
      .orderBy(asc(sfEventMembershipRules.createdAt), asc(sfEventMembershipRules.id))
    return rows.map(mapRule).filter((row): row is MembershipRuleRecord => Boolean(row))
  } catch {
    return []
  }
}

export async function createMembershipBook(input: {
  organizerUserId: string
  title: string
}): Promise<{ book: MembershipBookRecord } | { error: string }> {
  const organizerUserId = input.organizerUserId.trim()
  if (!organizerUserId) return { error: 'Sign in to create a membership book.' }
  const title = input.title.trim().slice(0, 200) || 'Untitled book'
  const id = crypto.randomUUID()
  try {
    await db.insert(sfEventMembershipBooks).values({
      id,
      organizerUserId,
      title,
      published: false,
    })
    const created = await findMembershipBookById(id)
    if (!created) return { error: 'Book created but could not be reloaded.' }
    return { book: created }
  } catch (error) {
    const missing = tableMissingMessage(error, 'sf_event_membership_books')
    if (missing) return { error: missing }
    return {
      error: error instanceof Error ? error.message : 'Could not create the book.',
    }
  }
}

export async function updateMembershipBook(input: {
  id: string
  title: string
  published: boolean
}): Promise<{ book: MembershipBookRecord } | { error: string }> {
  const id = input.id.trim()
  if (!id) return { error: 'Missing book id.' }
  const current = await findMembershipBookById(id)
  if (!current) return { error: 'Book not found.' }
  const title = input.title.trim().slice(0, 200) || current.title
  try {
    await db
      .update(sfEventMembershipBooks)
      .set({
        title,
        published: Boolean(input.published),
        updatedAt: new Date(),
      })
      .where(eq(sfEventMembershipBooks.id, id))
    const updated = await findMembershipBookById(id)
    if (!updated) return { error: 'Book saved but could not be reloaded.' }
    return { book: updated }
  } catch (error) {
    const missing = tableMissingMessage(error, 'sf_event_membership_books')
    if (missing) return { error: missing }
    return {
      error: error instanceof Error ? error.message : 'Could not save the book.',
    }
  }
}

export async function deleteMembershipBook(
  id: string,
): Promise<{ ok: true } | { error: string }> {
  const trimmed = id.trim()
  if (!trimmed) return { error: 'Missing book id.' }
  try {
    await db.delete(sfEventMembershipBooks).where(eq(sfEventMembershipBooks.id, trimmed))
    return { ok: true }
  } catch (error) {
    const missing = tableMissingMessage(error, 'sf_event_membership_books')
    if (missing) return { error: missing }
    return {
      error: error instanceof Error ? error.message : 'Could not delete the book.',
    }
  }
}

export async function createMembershipRule(input: {
  bookId: string
  kind: MembershipRuleKind
  scopeIds: string[]
  mode: PriceAdjustMode
  value: number
  bands: MembershipRuleRecord['bands']
}): Promise<{ rule: MembershipRuleRecord } | { error: string }> {
  const bookId = input.bookId.trim()
  if (!bookId) return { error: 'Missing book id.' }
  const book = await findMembershipBookById(bookId)
  if (!book) return { error: 'Book not found.' }
  const id = crypto.randomUUID()
  try {
    await db.insert(sfEventMembershipRules).values({
      id,
      bookId,
      kind: input.kind,
      scopeIds: parseMembershipScopeIds(input.scopeIds),
      mode: parseMembershipDiscountMode(input.mode),
      value: parseMembershipDiscountValue(input.value),
      bands: parseMembershipCountBands(input.bands),
    })
    const rules = await listMembershipRulesForBook(bookId)
    const created = rules.find((rule) => rule.id === id)
    if (!created) return { error: 'Rule created but could not be reloaded.' }
    return { rule: created }
  } catch (error) {
    const missing = tableMissingMessage(error, 'sf_event_membership_rules')
    if (missing) return { error: missing }
    return {
      error: error instanceof Error ? error.message : 'Could not add the rule.',
    }
  }
}

export async function deleteMembershipRule(
  id: string,
): Promise<{ ok: true; bookId: string } | { error: string }> {
  const trimmed = id.trim()
  if (!trimmed) return { error: 'Missing rule id.' }
  try {
    const [row] = await db
      .select()
      .from(sfEventMembershipRules)
      .where(eq(sfEventMembershipRules.id, trimmed))
      .limit(1)
    if (!row) return { error: 'Rule not found.' }
    await db.delete(sfEventMembershipRules).where(eq(sfEventMembershipRules.id, trimmed))
    return { ok: true, bookId: row.bookId }
  } catch (error) {
    const missing = tableMissingMessage(error, 'sf_event_membership_rules')
    if (missing) return { error: missing }
    return {
      error: error instanceof Error ? error.message : 'Could not delete the rule.',
    }
  }
}

export async function listAttendanceRowsForUser(
  userId: string,
): Promise<MembershipAttendanceRow[]> {
  const uid = userId.trim()
  if (!uid) return []
  try {
    const rows = await db
      .select({
        userId: sfEventRegistrations.userId,
        status: sfEventRegistrations.status,
        checkedInAt: sfEventRegistrations.checkedInAt,
        organizerUserId: sfEvents.organizerUserId,
        categoryId: sfEvents.categoryId,
        venueId: sfEvents.venueId,
        venueKind: sfVenues.kind,
      })
      .from(sfEventRegistrations)
      .innerJoin(sfEvents, eq(sfEventRegistrations.eventId, sfEvents.id))
      .leftJoin(sfVenues, eq(sfEvents.venueId, sfVenues.id))
      .where(eq(sfEventRegistrations.userId, uid))
    return rows.map((row) => ({
      userId: (row.userId || '').trim(),
      status: row.status || '',
      checkedInAt: row.checkedInAt,
      organizerUserId: (row.organizerUserId || '').trim(),
      categoryId: (row.categoryId || '').trim(),
      venueId: (row.venueId || '').trim(),
      venueKind: (row.venueKind || '').trim(),
    }))
  } catch {
    return []
  }
}

export async function loadBuyerProgressForOrganizer(input: {
  userId: string
  organizerUserId: string
}): Promise<MembershipBuyerProgress> {
  const rows = await listAttendanceRowsForUser(input.userId)
  return countBuyerProgressForOrganizer(rows, input)
}

export async function listPublishedBooksWithProgressForMember(
  userId: string,
): Promise<
  Array<{
    book: MembershipBookRecord
    progress: MembershipBuyerProgress
    badges: MembershipEarnedBadge[]
  }>
> {
  const uid = userId.trim()
  if (!uid) return []
  try {
    await awardMembershipLevelsForUser(uid)
  } catch (error) {
    console.error('[events] membership award catch-up failed', error)
  }
  const [books, rows, awards] = await Promise.all([
    listPublishedMembershipBooks(),
    listAttendanceRowsForUser(uid),
    listMembershipAwardsForUser(uid),
  ])
  const levels = await listMembershipLevelsForBooks(books.map((book) => book.id))
  const out: Array<{
    book: MembershipBookRecord
    progress: MembershipBuyerProgress
    badges: MembershipEarnedBadge[]
  }> = []
  for (const book of books) {
    const progress = countBuyerProgressForOrganizer(rows, {
      userId: uid,
      organizerUserId: book.organizerUserId,
    })
    if (!buyerHasMembershipProgress(progress)) continue
    out.push({
      book,
      progress,
      badges: earnedBadgesFromAwards({
        levels: levels.filter((level) => level.bookId === book.id),
        awards,
        bookId: book.id,
      }),
    })
  }
  return out
}

async function publishedBooksWithRulesForOrganizer(
  organizerUserId: string,
): Promise<MembershipBookWithRules[]> {
  const books = (await listMembershipBooksForOrganizer(organizerUserId)).filter(
    (book) => book.published,
  )
  const rules = await listMembershipRulesForBooks(books.map((book) => book.id))
  return books.map((book) => ({
    book,
    rules: rules.filter((rule) => rule.bookId === book.id),
  }))
}

/**
 * Resolve the buyer’s book discount for this event.
 * Empty user, unpublished books, and another organizer’s books yield null.
 */
export async function resolveBuyerBookDiscount(input: {
  userId: string | null | undefined
  event: MembershipQuoteEvent
  priceInEffect: number
}): Promise<MembershipBookDiscount | null> {
  const userId = String(input.userId ?? '').trim()
  const organizerUserId = input.event.organizerUserId.trim()
  if (!userId || !organizerUserId) return null
  try {
    const [books, progress] = await Promise.all([
      publishedBooksWithRulesForOrganizer(organizerUserId),
      loadBuyerProgressForOrganizer({ userId, organizerUserId }),
    ])
    return bestMembershipBookDiscount({
      books,
      event: input.event,
      progress,
      priceInEffect: input.priceInEffect,
    })
  } catch {
    return null
  }
}

export async function quoteEventContext(event: {
  organizerUserId: string
  categoryId: string
  venueId: string
}): Promise<MembershipQuoteEvent> {
  const venueId = (event.venueId || '').trim()
  let venueKind = ''
  if (venueId) {
    try {
      const [venue] = await db
        .select({ kind: sfVenues.kind })
        .from(sfVenues)
        .where(eq(sfVenues.id, venueId))
        .limit(1)
      venueKind = (venue?.kind || '').trim()
    } catch {
      venueKind = ''
    }
  }
  return {
    organizerUserId: (event.organizerUserId || '').trim(),
    categoryId: (event.categoryId || '').trim(),
    venueId,
    venueKind,
  }
}

export async function findMembershipRuleById(
  id: string,
): Promise<MembershipRuleRecord | null> {
  const trimmed = id.trim()
  if (!trimmed) return null
  try {
    const [row] = await db
      .select()
      .from(sfEventMembershipRules)
      .where(eq(sfEventMembershipRules.id, trimmed))
      .limit(1)
    return row ? mapRule(row) : null
  } catch {
    return null
  }
}

function mapLevel(
  row: typeof sfEventMembershipLevels.$inferSelect,
): MembershipLevelRecord {
  return {
    id: row.id,
    bookId: row.bookId,
    threshold: parseMembershipLevelThreshold(row.threshold),
    badgeTitle: parseMembershipBadgeTitle(row.badgeTitle) || 'Badge',
    badgeMediaId: parseMembershipBadgeMediaId(row.badgeMediaId),
  }
}

function mapAward(
  row: typeof sfEventMembershipAwards.$inferSelect,
): MembershipAwardRecord {
  return {
    id: row.id,
    userId: (row.userId || '').trim(),
    bookId: row.bookId,
    levelId: row.levelId,
    awardedAt:
      row.awardedAt instanceof Date
        ? row.awardedAt.toISOString()
        : String(row.awardedAt ?? ''),
  }
}

export async function findMembershipLevelById(
  id: string,
): Promise<MembershipLevelRecord | null> {
  const trimmed = id.trim()
  if (!trimmed) return null
  try {
    const [row] = await db
      .select()
      .from(sfEventMembershipLevels)
      .where(eq(sfEventMembershipLevels.id, trimmed))
      .limit(1)
    return row ? mapLevel(row) : null
  } catch {
    return null
  }
}

export async function listMembershipLevelsForBook(
  bookId: string,
): Promise<MembershipLevelRecord[]> {
  const id = bookId.trim()
  if (!id) return []
  try {
    const rows = await db
      .select()
      .from(sfEventMembershipLevels)
      .where(eq(sfEventMembershipLevels.bookId, id))
      .orderBy(asc(sfEventMembershipLevels.threshold), asc(sfEventMembershipLevels.id))
    return rows.map(mapLevel)
  } catch {
    return []
  }
}

export async function listMembershipLevelsForBooks(
  bookIds: readonly string[],
): Promise<MembershipLevelRecord[]> {
  const ids = [...new Set(bookIds.map((id) => id.trim()).filter(Boolean))]
  if (ids.length === 0) return []
  try {
    const rows = await db
      .select()
      .from(sfEventMembershipLevels)
      .where(inArray(sfEventMembershipLevels.bookId, ids))
      .orderBy(asc(sfEventMembershipLevels.threshold), asc(sfEventMembershipLevels.id))
    return rows.map(mapLevel)
  } catch {
    return []
  }
}

export async function createMembershipLevel(input: {
  bookId: string
  threshold: number
  badgeTitle: string
  badgeMediaId: string
}): Promise<{ level: MembershipLevelRecord } | { error: string }> {
  const bookId = input.bookId.trim()
  if (!bookId) return { error: 'Missing book id.' }
  const book = await findMembershipBookById(bookId)
  if (!book) return { error: 'Book not found.' }
  const badgeTitle = parseMembershipBadgeTitle(input.badgeTitle)
  if (!badgeTitle) return { error: 'Badge title is required.' }
  const id = crypto.randomUUID()
  try {
    await db.insert(sfEventMembershipLevels).values({
      id,
      bookId,
      threshold: parseMembershipLevelThreshold(input.threshold),
      badgeTitle,
      badgeMediaId: parseMembershipBadgeMediaId(input.badgeMediaId),
    })
    const created = await findMembershipLevelById(id)
    if (!created) return { error: 'Level created but could not be reloaded.' }
    return { level: created }
  } catch (error) {
    const missing = tableMissingMessage(error, 'sf_event_membership_levels')
    if (missing) return { error: missing }
    return {
      error: error instanceof Error ? error.message : 'Could not add the level.',
    }
  }
}

export async function deleteMembershipLevel(
  id: string,
): Promise<{ ok: true; bookId: string } | { error: string }> {
  const trimmed = id.trim()
  if (!trimmed) return { error: 'Missing level id.' }
  try {
    const [row] = await db
      .select()
      .from(sfEventMembershipLevels)
      .where(eq(sfEventMembershipLevels.id, trimmed))
      .limit(1)
    if (!row) return { error: 'Level not found.' }
    await db.delete(sfEventMembershipLevels).where(eq(sfEventMembershipLevels.id, trimmed))
    return { ok: true, bookId: row.bookId }
  } catch (error) {
    const missing = tableMissingMessage(error, 'sf_event_membership_levels')
    if (missing) return { error: missing }
    return {
      error: error instanceof Error ? error.message : 'Could not delete the level.',
    }
  }
}

export async function listMembershipAwardsForUser(
  userId: string,
): Promise<MembershipAwardRecord[]> {
  const uid = userId.trim()
  if (!uid) return []
  try {
    const rows = await db
      .select()
      .from(sfEventMembershipAwards)
      .where(eq(sfEventMembershipAwards.userId, uid))
      .orderBy(asc(sfEventMembershipAwards.awardedAt), asc(sfEventMembershipAwards.id))
    return rows.map(mapAward)
  } catch {
    return []
  }
}

export async function listMembershipAwardsForUsers(
  userIds: readonly string[],
): Promise<MembershipAwardRecord[]> {
  const ids = [...new Set(userIds.map((id) => id.trim()).filter(Boolean))]
  if (ids.length === 0) return []
  try {
    const rows = await db
      .select()
      .from(sfEventMembershipAwards)
      .where(inArray(sfEventMembershipAwards.userId, ids))
      .orderBy(asc(sfEventMembershipAwards.awardedAt), asc(sfEventMembershipAwards.id))
    return rows.map(mapAward)
  } catch {
    return []
  }
}

async function insertMembershipAward(plan: {
  userId: string
  bookId: string
  levelId: string
}): Promise<void> {
  await db
    .insert(sfEventMembershipAwards)
    .values({
      id: crypto.randomUUID(),
      userId: plan.userId,
      bookId: plan.bookId,
      levelId: plan.levelId,
    })
    .onConflictDoNothing()
}

/**
 * Write missing awards for this member on published books.
 * Uses the same check-in counts as slice 8. A second pass does not duplicate.
 */
export async function awardMembershipLevelsForUser(
  userId: string,
  organizerUserId?: string,
): Promise<MembershipAwardRecord[]> {
  const uid = userId.trim()
  if (!uid) return []
  const organizer = (organizerUserId || '').trim()
  const books = (await listPublishedMembershipBooks()).filter((book) =>
    organizer ? book.organizerUserId === organizer : true,
  )
  if (books.length === 0) return listMembershipAwardsForUser(uid)
  const [rows, levels, existing] = await Promise.all([
    listAttendanceRowsForUser(uid),
    listMembershipLevelsForBooks(books.map((book) => book.id)),
    listMembershipAwardsForUser(uid),
  ])
  for (const book of books) {
    const progress = countBuyerProgressForOrganizer(rows, {
      userId: uid,
      organizerUserId: book.organizerUserId,
    })
    const bookLevels = levels.filter((level) => level.bookId === book.id)
    const existingLevelIds = existing
      .filter((award) => award.bookId === book.id)
      .map((award) => award.levelId)
    const planned = planMembershipAwards({
      userId: uid,
      book,
      levels: bookLevels,
      games: progress.games,
      existingLevelIds,
    })
    for (const plan of planned) {
      await insertMembershipAward(plan)
    }
  }
  return listMembershipAwardsForUser(uid)
}

/** After a successful check-in, award levels for that member and organizer. */
export async function awardMembershipLevelsAfterCheckIn(input: {
  userId: string | null | undefined
  eventId: string
}): Promise<void> {
  const userId = String(input.userId ?? '').trim()
  const eventId = input.eventId.trim()
  if (!userId || !eventId) return
  try {
    const [event] = await db
      .select({ organizerUserId: sfEvents.organizerUserId })
      .from(sfEvents)
      .where(eq(sfEvents.id, eventId))
      .limit(1)
    const organizerUserId = (event?.organizerUserId || '').trim()
    if (!organizerUserId) return
    await awardMembershipLevelsForUser(userId, organizerUserId)
  } catch (error) {
    console.error('[events] membership award after check-in failed', error)
  }
}
