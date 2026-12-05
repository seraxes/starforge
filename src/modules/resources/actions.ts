'use server'

import { revalidatePath } from 'next/cache'

import { requireAdminArea } from '@/core/acl/access'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import {
  createDepot,
  deleteDepot,
  updateDepot,
} from './depots-store'
import {
  createItem,
  deleteItem,
  issueItemToUser,
  markItemLost,
  returnItemFromUser,
  transferItemToUser,
  updateItem,
} from './items-store'
import {
  createType,
  deleteType,
  setTypeEnabled,
  updateType,
} from './types-store'

export type ResourcesAdminActionState = {
  ok?: boolean
  error?: string
  message?: string
}

async function requireResourcesEdit(): Promise<
  { ok: true; userId: string } | { ok: false; error: string }
> {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.resources)) {
    return { ok: false, error: 'Resources is disabled.' }
  }
  const session = await requireAdminArea('admin.resources', 'edit')
  if (!session?.user?.id) {
    return { ok: false, error: 'Not allowed.' }
  }
  return { ok: true, userId: session.user.id }
}

function revalidateTypes() {
  revalidatePath('/admin/resources/types')
  revalidatePath('/admin/resources/items')
}

function revalidateItems() {
  revalidatePath('/admin/resources/items')
  revalidatePath('/account/items')
}

function revalidateDepots() {
  revalidatePath('/admin/resources/depots')
}

export async function createResourceTypeAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const result = await createType({
    key: formData.get('key'),
    label: formData.get('label'),
    tracking: formData.get('tracking'),
    enabled: formData.get('enabled'),
    handoverDocumentRequired: formData.get('handoverDocumentRequired'),
    sizeOptions: formData.get('sizeOptions'),
  })
  if (!result.ok) return { error: result.error }
  revalidateTypes()
  return { ok: true, message: 'Type saved.' }
}

export async function updateResourceTypeAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await updateType(id, {
    label: formData.get('label'),
    tracking: formData.get('tracking'),
    enabled: formData.get('enabled'),
    handoverDocumentRequired: formData.get('handoverDocumentRequired'),
    sizeOptions: formData.get('sizeOptions'),
  })
  if (!result.ok) return { error: result.error }
  revalidateTypes()
  return { ok: true, message: 'Type saved.' }
}

export async function deactivateResourceTypeAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await setTypeEnabled(id, false)
  if (!result.ok) return { error: result.error }
  revalidateTypes()
  return { ok: true, message: 'Type deactivated.' }
}

export async function activateResourceTypeAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await setTypeEnabled(id, true)
  if (!result.ok) return { error: result.error }
  revalidateTypes()
  return { ok: true, message: 'Type activated.' }
}

export async function deleteResourceTypeAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await deleteType(id)
  if (!result.ok) return { error: result.error }
  revalidateTypes()
  return { ok: true, message: 'Type deleted.' }
}

export async function createResourceItemAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const result = await createItem({
    typeId: formData.get('typeId'),
    label: formData.get('label'),
    note: formData.get('note'),
    holderKind: formData.get('holderKind'),
    holderId: formData.get('holderId'),
  })
  if (!result.ok) return { error: result.error }
  revalidateItems()
  return { ok: true, message: 'Item saved.' }
}

export async function updateResourceItemAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await updateItem(id, {
    label: formData.get('label'),
    note: formData.get('note'),
    status: formData.get('status'),
  })
  if (!result.ok) return { error: result.error }
  revalidateItems()
  return { ok: true, message: 'Item saved.' }
}

export async function issueResourceItemAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await issueItemToUser({
    itemId: id,
    holderUserId: formData.get('holderUserId'),
    actorUserId: gate.userId,
  })
  if (!result.ok) return { error: result.error }
  revalidateItems()
  return { ok: true, message: 'Item issued.' }
}

export async function returnResourceItemAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await returnItemFromUser({
    itemId: id,
    actorUserId: gate.userId,
  })
  if (!result.ok) return { error: result.error }
  revalidateItems()
  return { ok: true, message: 'Item returned.' }
}

export async function transferResourceItemAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await transferItemToUser({
    itemId: id,
    toUserId: formData.get('toUserId'),
    actorUserId: gate.userId,
  })
  if (!result.ok) return { error: result.error }
  revalidateItems()
  return { ok: true, message: 'Item transferred.' }
}

export async function markResourceItemLostAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await markItemLost({
    itemId: id,
    actorUserId: gate.userId,
  })
  if (!result.ok) return { error: result.error }
  revalidateItems()
  return { ok: true, message: 'Item marked lost.' }
}

export async function deleteResourceItemAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await deleteItem(id)
  if (!result.ok) return { error: result.error }
  revalidateItems()
  return { ok: true, message: 'Item deleted.' }
}

export async function createResourceDepotAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const result = await createDepot({
    key: formData.get('key'),
    label: formData.get('label'),
  })
  if (!result.ok) return { error: result.error }
  revalidateDepots()
  return { ok: true, message: 'Depot saved.' }
}

export async function updateResourceDepotAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await updateDepot(id, {
    label: formData.get('label'),
  })
  if (!result.ok) return { error: result.error }
  revalidateDepots()
  return { ok: true, message: 'Depot saved.' }
}

export async function deleteResourceDepotAction(
  _prev: ResourcesAdminActionState,
  formData: FormData,
): Promise<ResourcesAdminActionState> {
  const gate = await requireResourcesEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await deleteDepot(id)
  if (!result.ok) return { error: result.error }
  revalidateDepots()
  return { ok: true, message: 'Depot deleted.' }
}
