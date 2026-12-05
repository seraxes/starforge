/**
 * Load Leaving sections through pack doors.
 * Missing export, thrown call, or `{ ok: false, reason: 'disabled' }` → that
 * section is omitted; other sections still render. The page stores nothing.
 */

import type { AccessViewer } from '@/core/acl/types'

import {
  planLeavingContract,
  planLeavingHeldItems,
  planLeavingStatusLabel,
  planLeavingTicketRows,
  planLeavingVehicleAccess,
  planMoveToInactive,
} from './leaving-rules'
import type {
  LeavingIdentityFacts,
  LeavingSections,
} from './leaving-types'

export type LeavingDoorLoader = (
  id: string,
) => Promise<Record<string, unknown> | null>

export type LoadLeavingSectionsInput = {
  userId: string
  viewer: Pick<AccessViewer, 'isAppAdmin' | 'isRegistered' | 'userId' | 'groupIds'>
  loadDoor: LeavingDoorLoader
}

function doorOkValue(result: unknown): unknown | undefined {
  if (!result || typeof result !== 'object') return undefined
  const bag = result as { ok?: unknown; reason?: unknown; value?: unknown }
  if (bag.ok === false) return undefined
  if (bag.ok === true) return bag.value
  return result
}

function asRecordList(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return []
  return value.filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object')
}

function asFacts(value: unknown): LeavingIdentityFacts | null {
  if (!value || typeof value !== 'object') return null
  const row = value as Record<string, unknown>
  return {
    statusId: String(row.statusId ?? '').trim(),
    driverCode: String(row.driverCode ?? '').trim(),
    phone: String(row.phone ?? '').trim(),
    stationId: String(row.stationId ?? '').trim(),
    homeRunAllow: row.homeRunAllow === true,
    homeRunFreeKm:
      typeof row.homeRunFreeKm === 'number' && Number.isFinite(row.homeRunFreeKm)
        ? Math.floor(row.homeRunFreeKm)
        : 0,
    trainer: row.trainer === true,
    clearquote: String(row.clearquote ?? '').trim(),
  }
}

/**
 * Soft-fail per door so one broken pack cannot blank the page.
 * Empty userId → empty sections (caller shows the field only).
 */
export async function loadLeavingSections(
  input: LoadLeavingSectionsInput,
): Promise<LeavingSections> {
  const userId = String(input.userId ?? '').trim()
  const out: LeavingSections = {}
  if (!userId) return out

  // Held items — resources-api listHeldBy
  try {
    const door = await input.loadDoor('resources-api')
    if (door && typeof door.listHeldBy === 'function') {
      const result = await (
        door.listHeldBy as (arg: {
          holderKind: string
          holderId: string
        }) => Promise<unknown>
      )({ holderKind: 'user', holderId: userId })
      const value = doorOkValue(result)
      if (value !== undefined) {
        out.heldItems = planLeavingHeldItems(asRecordList(value), {
          holderKind: 'user',
          holderId: userId,
        })
      }
    }
  } catch (error) {
    console.error('[leaving] door resources-api failed', error)
  }

  // Vehicle access — fleet-api listCarsForPerson
  try {
    const door = await input.loadDoor('fleet-api')
    if (door && typeof door.listCarsForPerson === 'function') {
      const result = await (
        door.listCarsForPerson as (arg: { userId: string }) => Promise<unknown>
      )({ userId })
      const value = doorOkValue(result)
      if (value !== undefined) {
        out.vehicleAccess = planLeavingVehicleAccess(asRecordList(value))
      }
    }
  } catch (error) {
    console.error('[leaving] door fleet-api failed', error)
  }

  // Open tickets — support-api listOpenTicketsForUser
  try {
    const door = await input.loadDoor('support-api')
    if (door && typeof door.listOpenTicketsForUser === 'function') {
      const result = await (
        door.listOpenTicketsForUser as (arg: {
          userId: string
          viewer: LoadLeavingSectionsInput['viewer']
        }) => Promise<unknown>
      )({ userId, viewer: input.viewer })
      const value = doorOkValue(result)
      if (value !== undefined) {
        out.openTickets = planLeavingTicketRows(asRecordList(value))
      }
    }
  } catch (error) {
    console.error('[leaving] door support-api failed', error)
  }

  // Contract — documents-api-server listDocumentLinks (user, then onboarding)
  try {
    const door = await input.loadDoor('documents-api-server')
    if (door && typeof door.listDocumentLinks === 'function') {
      const listLinks = door.listDocumentLinks as (arg: {
        subjectKind: string
        subjectId: string
      }) => Promise<unknown>
      const userValue = doorOkValue(
        await listLinks({ subjectKind: 'user', subjectId: userId }),
      )
      if (userValue !== undefined) {
        let links = asRecordList(userValue)
        if (links.length === 0) {
          const onboardingValue = doorOkValue(
            await listLinks({ subjectKind: 'onboarding', subjectId: userId }),
          )
          if (onboardingValue !== undefined) {
            links = asRecordList(onboardingValue)
          }
        }
        out.contract = planLeavingContract(links)
      }
    }
  } catch (error) {
    console.error('[leaving] door documents-api-server failed', error)
  }

  // Onboarding status — getOnboardingIdentityFacts + listOnboardingStatuses
  try {
    const door = await input.loadDoor('onboarding-api-server')
    if (
      door &&
      typeof door.getOnboardingIdentityFacts === 'function' &&
      typeof door.listOnboardingStatuses === 'function'
    ) {
      const factsResult = await (
        door.getOnboardingIdentityFacts as (id: string) => Promise<unknown>
      )(userId)
      const statusesResult = await (
        door.listOnboardingStatuses as () => Promise<unknown>
      )()
      const factsValue = doorOkValue(factsResult)
      const statusesValue = doorOkValue(statusesResult)
      if (factsValue !== undefined && statusesValue !== undefined) {
        const facts = asFacts(factsValue) ?? {
          statusId: '',
          driverCode: '',
          phone: '',
          stationId: '',
          homeRunAllow: false,
          homeRunFreeKm: 0,
          trainer: false,
          clearquote: '',
        }
        const statuses = asRecordList(statusesValue)
        const planned = planMoveToInactive({ facts, statuses })
        out.onboarding = {
          statusLabel: planLeavingStatusLabel(facts, statuses),
          statusId: facts.statusId,
          inactiveStatusId: planned.ok ? planned.inactiveStatusId : null,
          facts,
        }
      }
    }
  } catch (error) {
    console.error('[leaving] door onboarding-api-server failed', error)
  }

  return out
}
