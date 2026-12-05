/**
 * Pure Leaving rules. No database. The page stores nothing.
 */

import type {
  LeavingContractView,
  LeavingHeldItemRow,
  LeavingIdentityFacts,
  LeavingTicketRow,
  LeavingVehicleRow,
} from './leaving-types'

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

/** Page access matches Company home (reuse decideCompanyHomeAccess at the call site). */

/** Move to inactive: app admin or admin.onboarding edit. */
export function decideLeavingMoveAccess(input: {
  isAppAdmin: boolean
  hasOnboardingEdit: boolean
}): boolean {
  if (input.isAppAdmin) return true
  return input.hasOnboardingEdit === true
}

/**
 * Held items for Leaving: assigned and lost only; hide in_stock.
 * Empty holder id → [].
 */
export function planLeavingHeldItems(
  items: ReadonlyArray<{ label?: unknown; status?: unknown; holderKind?: unknown; holderId?: unknown }>,
  input: { holderKind: unknown; holderId: unknown },
): LeavingHeldItemRow[] {
  const holderId = asTrimmed(input.holderId)
  if (!holderId) return []
  const holderKind = asTrimmed(input.holderKind)
  if (holderKind !== 'user') return []

  return items
    .filter(
      (row) =>
        asTrimmed(row.holderKind) === 'user' &&
        asTrimmed(row.holderId) === holderId &&
        (asTrimmed(row.status) === 'assigned' || asTrimmed(row.status) === 'lost'),
    )
    .map((row) => ({
      label: asTrimmed(row.label) || 'Item',
      status: asTrimmed(row.status),
    }))
}

/** Vehicle access rows (plate + access). */
export function planLeavingVehicleAccess(
  cars: ReadonlyArray<{ plate?: unknown; access?: unknown }>,
): LeavingVehicleRow[] {
  return cars.map((row) => ({
    plate: asTrimmed(row.plate) || '—',
    access: asTrimmed(row.access) || '—',
  }))
}

/** Open tickets: title + status (caller already filtered done / rejected). */
export function planLeavingTicketRows(
  tickets: ReadonlyArray<{ title?: unknown; status?: unknown }>,
): LeavingTicketRow[] {
  return tickets.map((row) => ({
    title: asTrimmed(row.title) || 'Ticket',
    status: asTrimmed(row.status),
  }))
}

/**
 * Newest document link status. Empty list → no contract.
 * Prefer subject kind user; caller falls back to onboarding when user list is empty.
 */
export function planLeavingContract(
  links: ReadonlyArray<{ status?: unknown; createdAt?: Date | string | number | null }>,
): LeavingContractView {
  if (!links.length) return { kind: 'none' }
  let newest = links[0]!
  let newestTime = toTime(newest.createdAt)
  for (let i = 1; i < links.length; i += 1) {
    const row = links[i]!
    const t = toTime(row.createdAt)
    if (t >= newestTime) {
      newest = row
      newestTime = t
    }
  }
  return { kind: 'status', status: asTrimmed(newest.status) || 'unknown' }
}

function toTime(raw: Date | string | number | null | undefined): number {
  if (raw instanceof Date) return raw.getTime()
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  if (typeof raw === 'string' && raw.trim()) {
    const t = Date.parse(raw)
    return Number.isFinite(t) ? t : 0
  }
  return 0
}

export type PlanMoveToInactiveInput = {
  facts: LeavingIdentityFacts
  statuses: ReadonlyArray<{ id?: unknown; key?: unknown }>
}

export type PlanMoveToInactiveResult =
  | {
      ok: true
      inactiveStatusId: string
      /** Existing facts with statusId set to inactive. */
      write: LeavingIdentityFacts
    }
  | { ok: false; reason: 'missing_inactive' }

/**
 * Plan a move to the status whose key is inactive.
 * Keeps phone, driver code, station, and the other facts.
 * Does not bypass Onboarding’s icon gate or unlock rules — the door write does that.
 */
export function planMoveToInactive(
  input: PlanMoveToInactiveInput,
): PlanMoveToInactiveResult {
  const inactive = input.statuses.find((row) => asTrimmed(row.key) === 'inactive')
  const inactiveStatusId = asTrimmed(inactive?.id)
  if (!inactiveStatusId) return { ok: false, reason: 'missing_inactive' }

  return {
    ok: true,
    inactiveStatusId,
    write: {
      ...input.facts,
      statusId: inactiveStatusId,
    },
  }
}

/** Status label for the current facts.statusId. */
export function planLeavingStatusLabel(
  facts: Pick<LeavingIdentityFacts, 'statusId'>,
  statuses: ReadonlyArray<{ id?: unknown; name?: unknown; displayLabel?: unknown; key?: unknown }>,
): string {
  const statusId = asTrimmed(facts.statusId)
  if (!statusId) return 'No status'
  const row = statuses.find((s) => asTrimmed(s.id) === statusId)
  if (!row) return 'Unknown status'
  const display = asTrimmed(row.displayLabel)
  if (display) return display
  const name = asTrimmed(row.name)
  if (name) return name
  return asTrimmed(row.key) || 'Unknown status'
}
