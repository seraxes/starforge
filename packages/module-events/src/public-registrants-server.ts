/**
 * Public registrant desk reads. Identity comes from Profiles; rows keep userId.
 */

import 'server-only'

import { eq } from 'drizzle-orm'

import type { AccessViewer } from '@/core/acl/types'
import { db, sfUsers } from '@/core/db'
import {
  getPersonaByHandle,
  getPersonas,
  listProfileDirectory,
  searchPublicPersonas,
} from '@/modules/profiles/api.server'

import { viewerMayEditEvent } from './edit-access-server'
import {
  decidePublicRegistrantOfferAdd,
  findRegistrationForUserOnThisEvent,
  publicRegistrantSearchMatches,
  type PublicRegistrantDeskData,
  type PublicRegistrantDeskRow,
  type PublicRegistrantDeskTier,
  type PublicRegistrantSearchHit,
} from './public-registrants'
import {
  listRegistrationsForEvent,
  type EventRegistrationRecord,
} from './registrations'
import { findEventById } from './store'
import { listTicketTiersForEvent } from './tiers'
import {
  countBuyerProgressForOrganizer,
  highestAwardedMembershipLevel,
} from './membership-books'
import {
  awardMembershipLevelsForUser,
  listAttendanceRowsForUser,
  listMembershipAwardsForUsers,
  listMembershipBooksForOrganizer,
  listMembershipLevelsForBooks,
} from './membership-books-store'

export type {
  PublicRegistrantDeskData,
  PublicRegistrantDeskRow,
  PublicRegistrantDeskTier,
  PublicRegistrantSearchHit,
}

const PERSONA_BATCH = 200

async function personasForUserIds(
  userIds: string[],
  viewer: AccessViewer,
): Promise<Map<string, { handle: string; displayName: string }>> {
  const out = new Map<string, { handle: string; displayName: string }>()
  const ids = [...new Set(userIds.map((id) => id.trim()).filter(Boolean))]
  for (let i = 0; i < ids.length; i += PERSONA_BATCH) {
    const batch = ids.slice(i, i + PERSONA_BATCH)
    try {
      const personas = await getPersonas(batch, viewer)
      for (const id of batch) {
        const persona = personas.get(id)
        out.set(id, {
          handle: (persona?.handle || '').trim(),
          displayName: (persona?.displayName || '').trim(),
        })
      }
    } catch {
      for (const id of batch) {
        if (!out.has(id)) out.set(id, { handle: '', displayName: '' })
      }
    }
  }
  return out
}

function deskRowFromRegistration(
  registration: EventRegistrationRecord,
  handle: string,
  tierTitle: string,
  progress: {
    games: number
    visits: number
    levelTitle: string
    badgeMediaId: string
  },
): PublicRegistrantDeskRow {
  return {
    id: registration.id,
    userId: registration.userId,
    name: registration.name,
    email: registration.email,
    handle,
    guests: registration.guests,
    attendance: registration.attendance,
    status: registration.status,
    ticketTierId: registration.ticketTierId,
    ticketTierTitle: tierTitle,
    notes: registration.notes,
    checkedInAt: registration.checkedInAt
      ? registration.checkedInAt.toISOString()
      : null,
    games: progress.games,
    visits: progress.visits,
    levelTitle: progress.levelTitle,
    badgeMediaId: progress.badgeMediaId,
  }
}

/** Load this event’s registrants. Null when the viewer may not edit the event. */
export async function loadPublicRegistrantDesk(
  event: { id: string; organizerUserId: string },
  viewer: AccessViewer,
): Promise<PublicRegistrantDeskData | null> {
  if (!(await viewerMayEditEvent(event, viewer))) return null
  const eventId = event.id.trim()
  if (!eventId) return null

  const [registrations, tiers] = await Promise.all([
    listRegistrationsForEvent(eventId, { includeCancelled: true }),
    listTicketTiersForEvent(eventId),
  ])
  const personas = await personasForUserIds(
    registrations.map((row) => row.userId),
    viewer,
  )
  const tierTitle = new Map(tiers.map((tier) => [tier.id, tier.title]))
  const organizerUserId = (event.organizerUserId || '').trim()
  const progressByUser = new Map<
    string,
    { games: number; visits: number; levelTitle: string; badgeMediaId: string }
  >()
  const userIds = [
    ...new Set(registrations.map((row) => row.userId.trim()).filter(Boolean)),
  ]
  const publishedBooks = organizerUserId
    ? (await listMembershipBooksForOrganizer(organizerUserId)).filter(
        (book) => book.published,
      )
    : []
  const levels = await listMembershipLevelsForBooks(
    publishedBooks.map((book) => book.id),
  )
  await Promise.all(
    userIds.map(async (userId) => {
      try {
        await awardMembershipLevelsForUser(userId, organizerUserId)
      } catch (error) {
        console.error('[events] membership award catch-up failed', error)
      }
      const rows = await listAttendanceRowsForUser(userId)
      const progress = countBuyerProgressForOrganizer(rows, {
        userId,
        organizerUserId,
      })
      const visits = Object.entries(progress.visitsByVenueId).reduce(
        (sum, [, n]) => sum + n,
        0,
      )
      progressByUser.set(userId, {
        games: progress.games,
        visits,
        levelTitle: '',
        badgeMediaId: '',
      })
    }),
  )
  const awards = await listMembershipAwardsForUsers(userIds)
  for (const userId of userIds) {
    const current = progressByUser.get(userId)
    if (!current) continue
    const userAwards = awards.filter((award) => award.userId === userId)
    const level = highestAwardedMembershipLevel(levels, userAwards)
    current.levelTitle = level?.badgeTitle || ''
    current.badgeMediaId = level?.badgeMediaId || ''
  }

  return {
    eventId,
    tiers: tiers.map((tier) => ({ id: tier.id, title: tier.title })),
    rows: registrations.map((registration) =>
      deskRowFromRegistration(
        registration,
        personas.get(registration.userId)?.handle || '',
        registration.ticketTierId
          ? tierTitle.get(registration.ticketTierId) || ''
          : '',
        progressByUser.get(registration.userId.trim()) || {
          games: 0,
          visits: 0,
          levelTitle: '',
          badgeMediaId: '',
        },
      ),
    ),
  }
}

export async function loadMemberRegistrationContact(
  userId: string,
): Promise<{ name: string; email: string } | null> {
  const id = userId.trim()
  if (!id) return null
  try {
    const [row] = await db
      .select({ email: sfUsers.email, name: sfUsers.name })
      .from(sfUsers)
      .where(eq(sfUsers.id, id))
      .limit(1)
    if (!row) return null
    return {
      name: (row.name || '').trim(),
      email: (row.email || '').trim().toLowerCase(),
    }
  } catch {
    return null
  }
}

function pushHit(
  hits: PublicRegistrantSearchHit[],
  seenUsers: Set<string>,
  seenRegs: Set<string>,
  hit: PublicRegistrantSearchHit,
) {
  const userId = hit.userId.trim()
  const registrationId = hit.registrationId.trim()
  if (userId) {
    if (seenUsers.has(userId)) return
    seenUsers.add(userId)
  }
  if (registrationId) {
    if (seenRegs.has(registrationId)) return
    seenRegs.add(registrationId)
  }
  hits.push({
    ...hit,
    userId,
    registrationId,
    offerAdd: decidePublicRegistrantOfferAdd({ userId, registrationId }),
  })
}

/**
 * Search members by username / name / email, then the registration on THIS event.
 * Guest rows without a userId still match name and email.
 */
export async function searchPublicEventRegistrants(input: {
  eventId: string
  query: string
  viewer: AccessViewer
}): Promise<PublicRegistrantSearchHit[]> {
  const eventId = input.eventId.trim()
  const query = input.query.trim().slice(0, 100)
  if (!eventId || !query) return []

  const event = await findEventById(eventId)
  if (!event) return []
  if (!(await viewerMayEditEvent(event, input.viewer))) return []

  const registrations = await listRegistrationsForEvent(eventId, {
    includeCancelled: true,
  })
  const personas = await personasForUserIds(
    registrations.map((row) => row.userId),
    input.viewer,
  )

  const hits: PublicRegistrantSearchHit[] = []
  const seenUsers = new Set<string>()
  const seenRegs = new Set<string>()

  const memberIds: Array<{
    userId: string
    handle: string
    displayName: string
  }> = []

  try {
    const personaHits = await searchPublicPersonas({ q: query, limit: 8 })
    for (const hit of personaHits) {
      memberIds.push({
        userId: hit.userId,
        handle: hit.handle,
        displayName: hit.displayName,
      })
    }
  } catch {
    /* Profiles search optional */
  }

  const handleQuery = query.replace(/^@/, '')
  try {
    const found = await getPersonaByHandle(handleQuery, input.viewer)
    const userId = (found?.persona.userId || '').trim()
    if (userId) {
      memberIds.push({
        userId,
        handle: (found?.persona.handle || handleQuery).trim(),
        displayName: (found?.persona.displayName || '').trim(),
      })
    }
  } catch {
    /* exact handle optional */
  }

  try {
    const directory = await listProfileDirectory({ q: query, limit: 8 })
    for (const row of directory) {
      memberIds.push({
        userId: row.userId,
        handle: (row.handle || '').trim(),
        displayName: (row.displayName || row.userName || '').trim(),
      })
    }
  } catch {
    /* directory search optional */
  }

  for (const member of memberIds) {
    const userId = member.userId.trim()
    if (!userId) continue
    const registration = findRegistrationForUserOnThisEvent(
      registrations,
      userId,
      eventId,
    )
    const persona = personas.get(userId)
    pushHit(hits, seenUsers, seenRegs, {
      userId,
      handle: member.handle || persona?.handle || '',
      displayName:
        member.displayName || persona?.displayName || registration?.name || userId,
      registrationId: registration?.id || '',
      name: registration?.name || member.displayName || '',
      offerAdd: false,
    })
  }

  for (const registration of registrations) {
    const handle = personas.get(registration.userId)?.handle || ''
    if (
      !publicRegistrantSearchMatches({
        query,
        name: registration.name,
        email: registration.email,
        handle,
      })
    ) {
      continue
    }
    pushHit(hits, seenUsers, seenRegs, {
      userId: registration.userId,
      handle,
      displayName:
        personas.get(registration.userId)?.displayName || registration.name,
      registrationId: registration.id,
      name: registration.name,
      offerAdd: false,
    })
  }

  return hits.slice(0, 12)
}

export async function resolvePublicRegistrantMember(input: {
  userId: string
  handle: string
  viewer: AccessViewer
}): Promise<{ userId: string; handle: string; displayName: string } | null> {
  const userId = input.userId.trim()
  if (userId) {
    const personas = await personasForUserIds([userId], input.viewer)
    const persona = personas.get(userId)
    return {
      userId,
      handle: persona?.handle || '',
      displayName: persona?.displayName || '',
    }
  }
  const handle = input.handle.trim().replace(/^@/, '')
  if (!handle) return null
  try {
    const found = await getPersonaByHandle(handle, input.viewer)
    const resolved = (found?.persona.userId || '').trim()
    if (!resolved) return null
    return {
      userId: resolved,
      handle: (found?.persona.handle || handle).trim(),
      displayName: (found?.persona.displayName || '').trim(),
    }
  } catch {
    return null
  }
}
