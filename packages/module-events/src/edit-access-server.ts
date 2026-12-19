/**
 * Session-bound event write gates. Staff is ACL / app admin, not `events.manage`.
 */

import 'server-only'

import { eq } from 'drizzle-orm'

import type { AccessViewer } from '@/core/acl/types'
import { aclLevelSatisfies } from '@/core/acl/levels'
import { listAdminLevelsForGroups } from '@/core/acl/permissions'
import { db } from '@/core/db'
import { sfEventOrganizerManagers } from '@/modules/events/schema'

import {
  decideViewerMayAssignStandingManagers,
  decideViewerMayCreateEvent,
  decideViewerMayEditEvent,
} from './edit-access'
import type { EventRecord, VenueRecord } from './types'
import {
  decideViewerMayCreateOrganizerPlace,
  decideViewerMayManageVenue,
} from './venue-access'
import {
  decideViewerMayCreateMembershipBook,
  decideViewerMayEditMembershipBook,
} from './membership-books'

/** App admin / developer, or group ACL `admin.events` at edit. Subscription is not staff. */
export async function viewerIsEventsStaff(viewer: AccessViewer): Promise<boolean> {
  if (viewer.isAppAdmin) return true
  if (!viewer.isRegistered || !viewer.userId) return false
  if (viewer.groupIds.length === 0) return false
  try {
    const levels = await listAdminLevelsForGroups(viewer.groupIds)
    return aclLevelSatisfies(levels.get('admin.events') ?? null, 'edit')
  } catch {
    return false
  }
}

/** Subscription `events.manage`. Pack off / missing door → false. */
export async function viewerHasEventsManage(
  viewer: AccessViewer,
): Promise<boolean> {
  const userId = (viewer.userId || '').trim()
  if (!userId || !viewer.isRegistered) return false
  try {
    const { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } = await import(
      '@/core/settings'
    )
    const settings = await getSiteSettings()
    if (!isCatalogModuleEnabled(settings, MODULE_IDS.subscriptions)) return false
    const { loadModuleDoor } = await import('@/generated/module-registry.server')
    const door = await loadModuleDoor('subscriptions-api')
    if (!door) return false
    const hasEntitlement = door.hasEntitlement as (
      userId: string,
      key: string,
    ) => Promise<boolean>
    const keys = door.ENTITLEMENT_KEYS as { eventsManage: string }
    return Boolean(await hasEntitlement(userId, keys.eventsManage))
  } catch {
    return false
  }
}

export async function listStandingManagerIds(
  organizerUserId: string,
): Promise<string[]> {
  const owner = organizerUserId.trim()
  if (!owner) return []
  try {
    const rows = await db
      .select({ managerUserId: sfEventOrganizerManagers.managerUserId })
      .from(sfEventOrganizerManagers)
      .where(eq(sfEventOrganizerManagers.organizerUserId, owner))
    return rows
      .map((row) => (row.managerUserId || '').trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

/**
 * True when the viewer may edit this event.
 * Order: staff → organizerUserId → standing team → deny.
 * A standing-team manager does not need `admin.events`.
 */
export async function viewerMayEditEvent(
  event: Pick<EventRecord, 'organizerUserId'>,
  viewer: AccessViewer,
): Promise<boolean> {
  const isStaff = await viewerIsEventsStaff(viewer)
  if (isStaff) return true
  const organizerUserId = (event.organizerUserId || '').trim()
  const standingManagerIds = organizerUserId
    ? await listStandingManagerIds(organizerUserId)
    : []
  return decideViewerMayEditEvent({
    isStaff: false,
    viewerUserId: viewer.userId,
    organizerUserId,
    standingManagerIds,
  })
}

/** Create: staff, or `events.manage`. A manager without that grant creates nothing. */
export async function viewerMayCreateEvent(
  viewer: AccessViewer,
): Promise<boolean> {
  const isStaff = await viewerIsEventsStaff(viewer)
  if (isStaff) return true
  const hasEventsManage = await viewerHasEventsManage(viewer)
  return decideViewerMayCreateEvent({ isStaff: false, hasEventsManage })
}

/** Organizer ids whose standing team includes this manager. */
export async function listOrganizerIdsManagedBy(
  managerUserId: string,
): Promise<string[]> {
  const manager = managerUserId.trim()
  if (!manager) return []
  try {
    const rows = await db
      .select({ organizerUserId: sfEventOrganizerManagers.organizerUserId })
      .from(sfEventOrganizerManagers)
      .where(eq(sfEventOrganizerManagers.managerUserId, manager))
    return rows
      .map((row) => (row.organizerUserId || '').trim())
      .filter(Boolean)
  } catch {
    return []
  }
}

/**
 * Standing-team assign: staff, or the organizer with `events.manage`.
 * Managers edit events; they do not assign other managers.
 */
export async function viewerMayAssignStandingManagers(
  viewer: AccessViewer,
  organizerUserId: string,
): Promise<boolean> {
  const isStaff = await viewerIsEventsStaff(viewer)
  if (isStaff) return true
  const hasEventsManage = await viewerHasEventsManage(viewer)
  return decideViewerMayAssignStandingManagers({
    isStaff: false,
    viewerUserId: viewer.userId,
    organizerUserId,
    hasEventsManage,
  })
}

/**
 * Manage a place: staff, or venue `ownerUserId` equals the viewer.
 * Managers pick; they do not add or edit those places.
 */
export async function viewerMayManageVenue(
  venue: Pick<VenueRecord, 'ownerUserId'>,
  viewer: AccessViewer,
): Promise<boolean> {
  const isStaff = await viewerIsEventsStaff(viewer)
  if (isStaff) return true
  return decideViewerMayManageVenue({
    isStaff: false,
    viewerUserId: viewer.userId,
    ownerUserId: venue.ownerUserId,
  })
}

/** Add a field or avenue: staff, or `events.manage`. */
export async function viewerMayCreateOrganizerPlace(
  viewer: AccessViewer,
): Promise<boolean> {
  const isStaff = await viewerIsEventsStaff(viewer)
  if (isStaff) return true
  const hasEventsManage = await viewerHasEventsManage(viewer)
  return decideViewerMayCreateOrganizerPlace({
    isStaff: false,
    hasEventsManage,
  })
}

/** Create a membership book: staff, or `events.manage`. Managers do not. */
export async function viewerMayCreateMembershipBook(
  viewer: AccessViewer,
): Promise<boolean> {
  const isStaff = await viewerIsEventsStaff(viewer)
  if (isStaff) return true
  const hasEventsManage = await viewerHasEventsManage(viewer)
  return decideViewerMayCreateMembershipBook({
    isStaff: false,
    hasEventsManage,
  })
}

/** Edit book rules: staff, or the organizer with `events.manage`. */
export async function viewerMayEditMembershipBook(
  book: { organizerUserId: string },
  viewer: AccessViewer,
): Promise<boolean> {
  const isStaff = await viewerIsEventsStaff(viewer)
  if (isStaff) return true
  const hasEventsManage = await viewerHasEventsManage(viewer)
  return decideViewerMayEditMembershipBook({
    isStaff: false,
    viewerUserId: viewer.userId,
    organizerUserId: book.organizerUserId,
    hasEventsManage,
  })
}
