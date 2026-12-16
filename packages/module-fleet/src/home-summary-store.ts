/**
 * Fleet Company home data load. Maps counts via home-summary-rules.
 */

import 'server-only'

import type { CompanyHomeRow } from '@/core/company-home/types'

import { planFleetHomeSummary } from './home-summary-rules'
import { listRentalsInStore, listShiftsInStore, listVehiclesInStore } from './store'

/** Load bags and plan Company home rows for `now`. */
export async function loadFleetHomeSummaryRows(now: Date): Promise<CompanyHomeRow[]> {
  const [vehicles, shifts, rentals] = await Promise.all([
    listVehiclesInStore(),
    listShiftsInStore(),
    listRentalsInStore(),
  ])
  return planFleetHomeSummary(
    {
      vehicles: vehicles.map((row) => ({ id: row.id, status: row.status })),
      shifts: shifts.map((row) => ({
        vehicleId: row.vehicleId,
        date: row.date,
        status: row.status,
      })),
      rentals: rentals.map((row) => ({ date: row.date })),
    },
    now,
  )
}
