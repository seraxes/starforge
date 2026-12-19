/**
 * Event write decide — staff, then organizer, then standing team, else deny.
 * Pure helpers stay client-safe so unit tests do not need a database.
 *
 * Staff is app admin / developer or ACL `admin.events` edit.
 * Subscription `events.manage` is the create grant, not staff.
 */

export type EventEditDecideInput = {
  isStaff: boolean
  viewerUserId: string | null | undefined
  organizerUserId: string | null | undefined
  standingManagerIds: readonly string[]
}

export type EventCreateDecideInput = {
  isStaff: boolean
  hasEventsManage: boolean
}

function trimId(raw: string | null | undefined): string {
  return String(raw ?? '').trim()
}

/** First non-empty `managerUserIds` entry, else empty (staff-owned). */
export function organizerUserIdFromManagerUserIds(
  managerUserIds: readonly unknown[],
): string {
  for (const entry of managerUserIds) {
    const id = trimId(String(entry ?? ''))
    if (id) return id
  }
  return ''
}

/**
 * Standing-team ids copied from `managerUserIds` when the event has an organizer.
 * Empty organizer → no team rows.
 */
export function standingManagerIdsFromBackfill(
  organizerUserId: string,
  managerUserIds: readonly unknown[],
): string[] {
  const owner = trimId(organizerUserId)
  if (!owner) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const entry of managerUserIds) {
    const id = trimId(String(entry ?? ''))
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

/**
 * Decide order: staff → organizerUserId → standing team → deny.
 * A manager write does not need `admin.events`.
 */
export function decideViewerMayEditEvent(input: EventEditDecideInput): boolean {
  if (input.isStaff) return true
  const viewerUserId = trimId(input.viewerUserId)
  if (!viewerUserId) return false
  const organizerUserId = trimId(input.organizerUserId)
  if (organizerUserId && viewerUserId === organizerUserId) return true
  if (!organizerUserId) return false
  return input.standingManagerIds.some((id) => trimId(id) === viewerUserId)
}

/** Create: staff, or a member with `events.manage`. Managers without that grant create nothing. */
export function decideViewerMayCreateEvent(input: EventCreateDecideInput): boolean {
  return Boolean(input.isStaff || input.hasEventsManage)
}

export type EventAssignManagersDecideInput = {
  isStaff: boolean
  viewerUserId: string | null | undefined
  organizerUserId: string | null | undefined
  hasEventsManage: boolean
}

/**
 * Standing-team assign: staff, or the organizer with `events.manage`.
 * A manager may edit events and does not assign other managers.
 */
export function decideViewerMayAssignStandingManagers(
  input: EventAssignManagersDecideInput,
): boolean {
  if (input.isStaff) return true
  const viewerUserId = trimId(input.viewerUserId)
  const organizerUserId = trimId(input.organizerUserId)
  if (!viewerUserId || !organizerUserId) return false
  if (viewerUserId !== organizerUserId) return false
  return Boolean(input.hasEventsManage)
}
