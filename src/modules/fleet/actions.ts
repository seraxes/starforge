'use server'

import { revalidatePath } from 'next/cache'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import {
  approveHomeRunClaimInStore,
  createHolidayInStore,
  createHomeRunClaimInStore,
  createLeaveInStore,
  createRentalCompanyInStore,
  createRentalInStore,
  createStationInStore,
  createVehicleInStore,
  denyHomeRunClaimInStore,
  ensureSeededShiftTypes,
  setVehicleAccessInStore,
} from './store'
import { isAccessKind } from './vehicle-rules'

export type FleetActionState = { ok: boolean; error?: string }

async function requireFleetEdit(): Promise<
  { ok: true; userId: string } | { ok: false; error: string }
> {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.fleet)) {
    return { ok: false, error: 'Fleet is disabled.' }
  }
  const session = await requireAdminArea('admin.fleet', 'edit')
  if (!session?.user?.id) {
    return { ok: false, error: 'Not allowed.' }
  }
  return { ok: true, userId: session.user.id }
}

export async function createStationAction(
  _prev: FleetActionState,
  formData: FormData,
): Promise<FleetActionState> {
  const gate = await requireFleetEdit()
  if (!gate.ok) return gate

  const result = await createStationInStore({
    shortName: formData.get('shortName'),
    title: formData.get('title'),
    address: formData.get('address'),
    published: formData.get('published') === 'on' || formData.get('published') === 'true',
    sortOrder: formData.get('sortOrder'),
    contacts: [
      {
        role: String(formData.get('contactRole') ?? 'dispatcher'),
        name: String(formData.get('contactName') ?? ''),
        phone: String(formData.get('contactPhone') ?? ''),
        email: String(formData.get('contactEmail') ?? ''),
      },
    ].filter((c) => c.name.trim() || c.phone.trim() || c.email.trim()),
  })
  if (!result.ok) return { ok: false, error: result.error }
  revalidatePath('/admin/fleet/stations')
  return { ok: true }
}

export async function createVehicleAction(
  _prev: FleetActionState,
  formData: FormData,
): Promise<FleetActionState> {
  const gate = await requireFleetEdit()
  if (!gate.ok) return gate

  const result = await createVehicleInStore({
    stationId: formData.get('stationId'),
    plate: formData.get('plate'),
    make: formData.get('make'),
    model: formData.get('model'),
    vin: formData.get('vin'),
    releaseDate: formData.get('releaseDate'),
    notes: formData.get('notes'),
    status: formData.get('status') || 'available',
    phoneLabel: formData.get('phoneLabel'),
    phoneLastFour: formData.get('phoneLastFour'),
    fuelCardLabel: formData.get('fuelCardLabel'),
    fuelCardLastFour: formData.get('fuelCardLastFour'),
    registrationMediaId: formData.get('registrationMediaId'),
    insuranceMediaId: formData.get('insuranceMediaId'),
    coordinatorUserId: formData.get('coordinatorUserId'),
  })
  if (!result.ok) return { ok: false, error: result.error }

  const accessUserId = String(formData.get('accessUserId') ?? '').trim()
  const accessKind = String(formData.get('accessKind') ?? '').trim()
  if (accessUserId && isAccessKind(accessKind)) {
    await setVehicleAccessInStore({
      vehicleId: result.vehicle.id,
      userId: accessUserId,
      access: accessKind,
    })
  }

  revalidatePath('/admin/fleet/vehicles')
  return { ok: true }
}

export async function ensureShiftTypesAction(): Promise<FleetActionState> {
  const gate = await requireFleetEdit()
  if (!gate.ok) return gate
  await ensureSeededShiftTypes()
  revalidatePath('/admin/fleet/shifts')
  return { ok: true }
}

export async function createLeaveAction(
  _prev: FleetActionState,
  formData: FormData,
): Promise<FleetActionState> {
  const gate = await requireFleetEdit()
  if (!gate.ok) return gate
  const result = await createLeaveInStore({
    userId: String(formData.get('userId') ?? ''),
    date: String(formData.get('date') ?? ''),
  })
  if (!result.ok) return { ok: false, error: result.error }
  revalidatePath('/admin/fleet/leave')
  return { ok: true }
}

export async function createHolidayAction(
  _prev: FleetActionState,
  formData: FormData,
): Promise<FleetActionState> {
  const gate = await requireFleetEdit()
  if (!gate.ok) return gate
  const result = await createHolidayInStore({
    kind: String(formData.get('kind') ?? ''),
    month: Number(formData.get('month') ?? 0),
    day: Number(formData.get('day') ?? 0),
    onceDate: String(formData.get('onceDate') ?? ''),
    easterOffset: Number(formData.get('easterOffset') ?? 0),
    label: String(formData.get('label') ?? ''),
  })
  if (!result.ok) return { ok: false, error: result.error }
  revalidatePath('/admin/fleet/holidays')
  return { ok: true }
}

export async function createRentalCompanyAction(
  _prev: FleetActionState,
  formData: FormData,
): Promise<FleetActionState> {
  const gate = await requireFleetEdit()
  if (!gate.ok) return gate
  const result = await createRentalCompanyInStore({
    name: String(formData.get('name') ?? ''),
    published: formData.get('published') === 'on' || formData.get('published') === 'true',
  })
  if (!result.ok) return { ok: false, error: result.error }
  revalidatePath('/admin/fleet/rentals')
  return { ok: true }
}

export async function createRentalAction(
  _prev: FleetActionState,
  formData: FormData,
): Promise<FleetActionState> {
  const gate = await requireFleetEdit()
  if (!gate.ok) return gate
  const result = await createRentalInStore({
    vehicleId: String(formData.get('vehicleId') ?? ''),
    companyId: String(formData.get('companyId') ?? ''),
    date: String(formData.get('date') ?? ''),
    label: String(formData.get('label') ?? ''),
    note: String(formData.get('note') ?? ''),
  })
  if (!result.ok) return { ok: false, error: result.error }
  revalidatePath('/admin/fleet/rentals')
  return { ok: true }
}

export async function createHomeRunClaimAction(
  _prev: FleetActionState,
  formData: FormData,
): Promise<FleetActionState> {
  const gate = await requireFleetEdit()
  if (!gate.ok) return gate
  const result = await createHomeRunClaimInStore({
    shiftId: String(formData.get('shiftId') ?? ''),
    tookUserId: String(formData.get('tookUserId') ?? ''),
    returnUserId: String(formData.get('returnUserId') ?? ''),
    returnDate: String(formData.get('returnDate') ?? ''),
    leg1Km: Number(formData.get('leg1Km') ?? 0),
    leg2Km: Number(formData.get('leg2Km') ?? 0),
  })
  if (!result.ok) return { ok: false, error: result.error }
  revalidatePath('/admin/fleet/home-run')
  return { ok: true }
}

export async function approveHomeRunClaimAction(
  _prev: FleetActionState,
  formData: FormData,
): Promise<FleetActionState> {
  const gate = await requireFleetEdit()
  if (!gate.ok) return gate
  const result = await approveHomeRunClaimInStore({
    claimId: String(formData.get('claimId') ?? ''),
  })
  if (!result.ok) return { ok: false, error: result.error }
  revalidatePath('/admin/fleet/home-run')
  return { ok: true }
}

export async function denyHomeRunClaimAction(
  _prev: FleetActionState,
  formData: FormData,
): Promise<FleetActionState> {
  const gate = await requireFleetEdit()
  if (!gate.ok) return gate
  const result = await denyHomeRunClaimInStore({
    claimId: String(formData.get('claimId') ?? ''),
  })
  if (!result.ok) return { ok: false, error: result.error }
  revalidatePath('/admin/fleet/home-run')
  return { ok: true }
}
