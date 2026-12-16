/**
 * Pure vehicle / contact field validation (Fleet slice 2).
 */

import { validateLastFourDigits } from './shift-rules'
import type {
  FleetStationContactRole,
  FleetVehicleAccessKind,
  FleetVehicleStatus,
} from './types'

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function asBool(raw: unknown, fallback = false): boolean {
  if (typeof raw === 'boolean') return raw
  if (raw == null || raw === '') return fallback
  const s = String(raw).trim().toLowerCase()
  if (s === '1' || s === 'true' || s === 'on' || s === 'yes') return true
  if (s === '0' || s === 'false' || s === 'off' || s === 'no') return false
  return fallback
}

function asInt(raw: unknown, fallback = 0): number {
  const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim())
  if (!Number.isFinite(n)) return fallback
  return Math.floor(n)
}

export function isVehicleStatus(raw: string): raw is FleetVehicleStatus {
  return raw === 'available' || raw === 'service' || raw === 'unavailable'
}

export function isAccessKind(raw: string): raw is FleetVehicleAccessKind {
  return raw === 'priority' || raw === 'secondary'
}

export function isContactRole(raw: string): raw is FleetStationContactRole {
  return raw === 'dispatcher' || raw === 'supervisor'
}

export type StationFieldInput = {
  shortName?: unknown
  title?: unknown
  address?: unknown
  published?: unknown
  sortOrder?: unknown
}

export type StationFieldValues = {
  shortName: string
  title: string
  address: string
  published: boolean
  sortOrder: number
}

export function validateStationFields(
  input: StationFieldInput,
): { ok: true; values: StationFieldValues } | { ok: false; error: string } {
  const shortName = asTrimmed(input.shortName)
  const title = asTrimmed(input.title)
  if (!shortName) return { ok: false, error: 'Station short name is required.' }
  if (!title) return { ok: false, error: 'Station title is required.' }
  return {
    ok: true,
    values: {
      shortName,
      title,
      address: asTrimmed(input.address),
      published: asBool(input.published, false),
      sortOrder: asInt(input.sortOrder, 0),
    },
  }
}

export type VehicleFieldInput = {
  stationId?: unknown
  plate?: unknown
  make?: unknown
  model?: unknown
  vin?: unknown
  releaseDate?: unknown
  notes?: unknown
  status?: unknown
  phoneLabel?: unknown
  phoneLastFour?: unknown
  fuelCardLabel?: unknown
  fuelCardLastFour?: unknown
  registrationMediaId?: unknown
  insuranceMediaId?: unknown
  coordinatorUserId?: unknown
}

export type VehicleFieldValues = {
  stationId: string
  plate: string
  make: string
  model: string
  vin: string
  releaseDate: string
  notes: string
  status: FleetVehicleStatus
  phoneLabel: string
  phoneLastFour: string
  fuelCardLabel: string
  fuelCardLastFour: string
  registrationMediaId: string
  insuranceMediaId: string
  coordinatorUserId: string
}

export function validateVehicleFields(
  input: VehicleFieldInput,
): { ok: true; values: VehicleFieldValues } | { ok: false; error: string } {
  const stationId = asTrimmed(input.stationId)
  if (!stationId) return { ok: false, error: 'Station is required.' }
  const plate = asTrimmed(input.plate)
  if (!plate) return { ok: false, error: 'Plate is required.' }

  const statusRaw = asTrimmed(input.status) || 'available'
  if (!isVehicleStatus(statusRaw)) {
    return { ok: false, error: 'Vehicle status must be available, service, or unavailable.' }
  }

  const phone = validateLastFourDigits(input.phoneLastFour, 'Phone')
  if (!phone.ok) return phone
  const fuel = validateLastFourDigits(input.fuelCardLastFour, 'Fuel card')
  if (!fuel.ok) return fuel

  return {
    ok: true,
    values: {
      stationId,
      plate,
      make: asTrimmed(input.make),
      model: asTrimmed(input.model),
      vin: asTrimmed(input.vin),
      releaseDate: asTrimmed(input.releaseDate),
      notes: asTrimmed(input.notes),
      status: statusRaw,
      phoneLabel: asTrimmed(input.phoneLabel),
      phoneLastFour: phone.value,
      fuelCardLabel: asTrimmed(input.fuelCardLabel),
      fuelCardLastFour: fuel.value,
      registrationMediaId: asTrimmed(input.registrationMediaId),
      insuranceMediaId: asTrimmed(input.insuranceMediaId),
      coordinatorUserId: asTrimmed(input.coordinatorUserId),
    },
  }
}
