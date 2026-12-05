/**
 * Pure Fleet Company home row planning.
 * Unit tests inject `now` — no clock, no database.
 */

import type { CompanyHomeRow } from '@/core/company-home/types'

import {
  addDays,
  formatDateOnly,
  isOccupyingStatus,
} from './shift-rules'
import type { FleetShiftStatus } from './types'

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

export type FleetHomeSummaryInput = {
  vehicles: ReadonlyArray<{ id: string; status: string }>
  shifts: ReadonlyArray<{ vehicleId: string; date: string; status: string }>
  rentals: ReadonlyArray<{ date: string }>
}

/**
 * Tomorrow's unfilled shifts (available vehicle with no occupying shift
 * tomorrow), vehicles in service, rentals today.
 */
export function planFleetHomeSummary(
  input: FleetHomeSummaryInput,
  now: Date,
): CompanyHomeRow[] {
  const today = formatDateOnly(now)
  const tomorrow = addDays(today, 1) ?? ''

  const occupiedTomorrow = new Set<string>()
  for (const shift of input.shifts) {
    if (asTrimmed(shift.date) !== tomorrow) continue
    const status = asTrimmed(shift.status) as FleetShiftStatus
    if (!isOccupyingStatus(status)) continue
    const vehicleId = asTrimmed(shift.vehicleId)
    if (vehicleId) occupiedTomorrow.add(vehicleId)
  }

  let unfilledTomorrow = 0
  let inService = 0
  for (const vehicle of input.vehicles) {
    const status = asTrimmed(vehicle.status)
    if (status === 'service') inService += 1
    if (status !== 'available') continue
    const id = asTrimmed(vehicle.id)
    if (!id) continue
    if (!occupiedTomorrow.has(id)) unfilledTomorrow += 1
  }

  let rentalsToday = 0
  for (const rental of input.rentals) {
    if (asTrimmed(rental.date) === today) rentalsToday += 1
  }

  return [
    {
      key: 'fleet.unfilled_tomorrow',
      label: "Tomorrow's unfilled shifts",
      count: unfilledTomorrow,
      href: '/admin/fleet/shifts',
      tone: 'default',
    },
    {
      key: 'fleet.in_service',
      label: 'Vehicles in service',
      count: inService,
      href: '/admin/fleet/vehicles',
      tone: 'default',
    },
    {
      key: 'fleet.rentals_today',
      label: 'Rentals today',
      count: rentalsToday,
      href: '/admin/fleet/rentals',
      tone: 'default',
    },
  ]
}
