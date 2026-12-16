'use server'

import { revalidatePath } from 'next/cache'

import { requireAdminArea } from '@/core/acl/access'
import { getRateLimiter } from '@/core/security/rate-limit'
import { MODULE_IDS, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'

import { planInspectionWrite } from './template-rules'
import {
  createItem,
  createTemplate,
  deleteItem,
  deleteTemplate,
  getTemplateById,
  setTemplateEnabled,
  updateItem,
  updateTemplate,
} from './templates-store'
import {
  countRunsForTemplateKey,
  finishRunInStore,
  startRunInStore,
} from './runs-store'

export type InspectionAdminActionState = {
  ok?: boolean
  error?: string
  message?: string
}

const INSPECTION_RUN_RATE_LIMIT_MAX = 30
const INSPECTION_RUN_RATE_LIMIT_WINDOW_SEC = 60 * 10

async function requireInspectionEdit(): Promise<
  { ok: true; userId: string } | { ok: false; error: string }
> {
  const settings = await getSiteSettingsLive()
  const packOn = isCatalogModuleEnabled(settings, MODULE_IDS.inspection)
  const writeGate = planInspectionWrite(packOn)
  if (!writeGate.ok) {
    return { ok: false, error: 'Inspection is disabled.' }
  }
  const session = await requireAdminArea('admin.inspection', 'edit')
  if (!session?.user?.id) {
    return { ok: false, error: 'Not allowed.' }
  }
  return { ok: true, userId: session.user.id }
}

async function packEnabledFlag(): Promise<boolean> {
  const settings = await getSiteSettingsLive()
  return isCatalogModuleEnabled(settings, MODULE_IDS.inspection)
}

function revalidateInspection() {
  revalidatePath('/admin/inspection')
}

export async function createInspectionTemplateAction(
  _prev: InspectionAdminActionState,
  formData: FormData,
): Promise<InspectionAdminActionState> {
  const gate = await requireInspectionEdit()
  if (!gate.ok) return { error: gate.error }

  const result = await createTemplate({
    key: formData.get('key'),
    label: formData.get('label'),
    subjectKind: formData.get('subjectKind'),
    enabled: formData.has('enabled'),
  })
  if (!result.ok) return { error: result.error }
  revalidateInspection()
  return { ok: true, message: 'Template saved.' }
}

export async function updateInspectionTemplateAction(
  _prev: InspectionAdminActionState,
  formData: FormData,
): Promise<InspectionAdminActionState> {
  const gate = await requireInspectionEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await updateTemplate(id, {
    label: formData.get('label'),
    subjectKind: formData.get('subjectKind'),
    enabled: formData.has('enabled'),
  })
  if (!result.ok) return { error: result.error }
  revalidateInspection()
  return { ok: true, message: 'Template saved.' }
}

export async function deactivateInspectionTemplateAction(
  _prev: InspectionAdminActionState,
  formData: FormData,
): Promise<InspectionAdminActionState> {
  const gate = await requireInspectionEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await setTemplateEnabled(id, false)
  if (!result.ok) return { error: result.error }
  revalidateInspection()
  return { ok: true, message: 'Template deactivated.' }
}

export async function activateInspectionTemplateAction(
  _prev: InspectionAdminActionState,
  formData: FormData,
): Promise<InspectionAdminActionState> {
  const gate = await requireInspectionEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await setTemplateEnabled(id, true)
  if (!result.ok) return { error: result.error }
  revalidateInspection()
  return { ok: true, message: 'Template activated.' }
}

export async function deleteInspectionTemplateAction(
  _prev: InspectionAdminActionState,
  formData: FormData,
): Promise<InspectionAdminActionState> {
  const gate = await requireInspectionEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const existing = await getTemplateById(id)
  if (!existing) return { error: 'Template not found.' }
  const runCount = await countRunsForTemplateKey(existing.key)
  const result = await deleteTemplate(id, runCount)
  if (!result.ok) return { error: result.error }
  revalidateInspection()
  return { ok: true, message: 'Template deleted.' }
}

export async function createInspectionItemAction(
  _prev: InspectionAdminActionState,
  formData: FormData,
): Promise<InspectionAdminActionState> {
  const gate = await requireInspectionEdit()
  if (!gate.ok) return { error: gate.error }

  const result = await createItem({
    templateId: formData.get('templateId'),
    label: formData.get('label'),
    response: formData.get('response'),
    required: formData.has('required'),
    sortOrder: formData.get('sortOrder'),
  })
  if (!result.ok) return { error: result.error }
  revalidateInspection()
  return { ok: true, message: 'Item saved.' }
}

export async function updateInspectionItemAction(
  _prev: InspectionAdminActionState,
  formData: FormData,
): Promise<InspectionAdminActionState> {
  const gate = await requireInspectionEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await updateItem(id, {
    label: formData.get('label'),
    response: formData.get('response'),
    required: formData.has('required'),
    sortOrder: formData.get('sortOrder'),
  })
  if (!result.ok) return { error: result.error }
  revalidateInspection()
  return { ok: true, message: 'Item saved.' }
}

export async function deleteInspectionItemAction(
  _prev: InspectionAdminActionState,
  formData: FormData,
): Promise<InspectionAdminActionState> {
  const gate = await requireInspectionEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  const result = await deleteItem(id)
  if (!result.ok) return { error: result.error }
  revalidateInspection()
  return { ok: true, message: 'Item deleted.' }
}

export async function startInspectionRunAction(
  _prev: InspectionAdminActionState,
  formData: FormData,
): Promise<InspectionAdminActionState> {
  const gate = await requireInspectionEdit()
  if (!gate.ok) return { error: gate.error }

  const packEnabled = await packEnabledFlag()
  const limited = await getRateLimiter().consume(`inspection-start:${gate.userId}`, {
    limit: INSPECTION_RUN_RATE_LIMIT_MAX,
    windowSec: INSPECTION_RUN_RATE_LIMIT_WINDOW_SEC,
  })
  const result = await startRunInStore({
    packEnabled,
    rateLimitOk: limited.ok,
    templateId: String(formData.get('templateId') ?? ''),
    subjectId: formData.get('subjectId'),
    subjectLabel: formData.get('subjectLabel'),
    inspectorUserId: gate.userId,
  })
  if (!result.ok) {
    if (result.reason === 'rate_limited') {
      return {
        error: `Too many requests. Try again in ${limited.retryAfterSec ?? 60}s.`,
      }
    }
    return { error: result.error }
  }
  revalidateInspection()
  return { ok: true, message: 'Run started.' }
}

function collectFinishResults(formData: FormData): Array<{
  itemId: string
  value: string
  mediaIds: string
  ticketId: string
}> {
  const itemIds = formData.getAll('itemId').map((v) => String(v ?? '').trim()).filter(Boolean)
  const out: Array<{
    itemId: string
    value: string
    mediaIds: string
    ticketId: string
  }> = []
  for (const itemId of itemIds) {
    out.push({
      itemId,
      value: String(formData.get(`value_${itemId}`) ?? ''),
      mediaIds: String(formData.get(`mediaIds_${itemId}`) ?? ''),
      ticketId: String(formData.get(`ticketId_${itemId}`) ?? ''),
    })
  }
  return out
}

export async function finishInspectionRunAction(
  _prev: InspectionAdminActionState,
  formData: FormData,
): Promise<InspectionAdminActionState> {
  const gate = await requireInspectionEdit()
  if (!gate.ok) return { error: gate.error }

  const packEnabled = await packEnabledFlag()
  const limited = await getRateLimiter().consume(`inspection-finish:${gate.userId}`, {
    limit: INSPECTION_RUN_RATE_LIMIT_MAX,
    windowSec: INSPECTION_RUN_RATE_LIMIT_WINDOW_SEC,
  })
  const runId = String(formData.get('runId') ?? '').trim()
  const result = await finishRunInStore({
    packEnabled,
    rateLimitOk: limited.ok,
    runId,
    results: collectFinishResults(formData),
  })
  if (!result.ok) {
    if (result.reason === 'rate_limited') {
      return {
        error: `Too many requests. Try again in ${limited.retryAfterSec ?? 60}s.`,
      }
    }
    return { error: result.error }
  }
  revalidateInspection()
  return {
    ok: true,
    message: result.run.result === 'fail' ? 'Run finished: fail.' : 'Run finished: pass.',
  }
}
