'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { revalidatePath } from '@/core/content/defer-revalidate'

import {
  getAccessViewer,
  getAdminAccessViewer,
  requireAdminArea,
  viewerMayAccessAdminResource,
} from '@/core/acl/access'
import { clientIp } from '@/core/security/client-ip'
import { getRateLimiter } from '@/core/security/rate-limit'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import {
  evaluateAndValidateFields,
  type FormFieldDef,
  type FormSubmissionPayload,
} from '@/modules/forms/api'
import {
  createFormSubmissionForUser,
  listLatestFormSubmissionForUser,
  loadFormDefinition,
  updateLatestFormSubmissionForUser,
} from '@/modules/forms/api.server'

import { applyPersonWithRuntime } from './apply-runtime'
import {
  createDashboardTile,
  deleteDashboardTile,
  updateDashboardTile,
} from './dashboard-tile-store'
import { asDashboardTileStatusIdList } from './dashboard-tile-rules'
import { createDepot, deleteDepot, updateDepot } from './depot-store'
import {
  fillEventConfirmationWithRuntime,
  sendEventConfirmationWithRuntime,
} from './confirmation-runtime'
import {
  createEventType,
  deleteEventType,
  getEventTypeByKey,
  setEventTypeEnabled,
  updateEventType,
} from './event-type-store'
import { asEventTypeStringList } from './event-type-catalog-rules'
import { createTag, deleteTag, updateTag } from './tag-store'
import { seedOnboardingEmailStarters } from './email-starters'
import { invitePersonWithRuntime } from './invite-runtime'
import {
  createCall,
  createEvent,
  createNote,
  deleteEvent,
  setEventOutcome,
  updateCall,
  updateEvent,
  upsertFollowUp,
} from './procedure-store'
import { saveOnboardingModuleSettings } from './settings'
import { mayEditStatusForm } from './status-form-edit-rules'
import {
  addStatusUnlock,
  approveRequiredIcon,
  clearRequiredIconApproval,
  createStatus,
  deleteStatus,
  ensureSeededStatuses,
  getIdentityFacts,
  getStatusById,
  getStatusByKey,
  listStatuses,
  removeStatusUnlock,
  reorderStatuses,
  updateStatus,
  writeIdentityFacts,
} from './store'
import {
  createTrainerSlot,
  recordQuizAttempt,
  saveTrainingReport,
  updateTrainerSlot,
  upsertTrainer,
} from './training-store'
import { emptyTrainingChecklist } from './training-rules'
import { savePersonValidUntilDates } from './valid-until-store'
import { sendPersonCardCompanyContract } from './company-contract-send-store'
import { syncPersonCardSignedContractSlot } from './company-contract-signed-slot-store'

export type OnboardingAdminActionState = {
  error?: string
  ok?: boolean
  message?: string
  userId?: string
  /** Forms definition id after Create on a status with no form. */
  formId?: string
  /** Event confirmation draft (fill action). */
  subject?: string
  body?: string
  templateId?: string
  toEmail?: string
}

async function requireOnboardingAdmin(): Promise<
  | { denied: OnboardingAdminActionState; session: null }
  | { denied: null; session: { user: { id: string } } }
> {
  const session = await requireAdminArea('admin.onboarding', 'edit')
  if (!session?.user?.id) {
    return {
      denied: {
        error:
          'Sign in with Onboarding admin access (app admin or ACL → Onboarding) to manage people.',
      },
      session: null,
    }
  }
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.onboarding)) {
    return {
      denied: { error: 'Onboarding is disabled. Enable it under Settings → Modules.' },
      session: null,
    }
  }
  return { denied: null, session: { user: { id: session.user.id } } }
}

function revalidateOnboardingAdmin(userId?: string) {
  revalidatePath('/admin/onboarding')
  revalidatePath('/admin/onboarding/statuses')
  revalidatePath('/admin/onboarding/settings')
  revalidatePath('/admin/onboarding/training')
  if (userId) revalidatePath(`/admin/onboarding/people/${userId}`)
}

function parseChecklistFromForm(formData: FormData) {
  const raw = formData.get('checklistJson')
  if (typeof raw === 'string' && raw.trim()) return raw
  return JSON.stringify(emptyTrainingChecklist())
}

export async function createOnboardingStatusAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  await ensureSeededStatuses()
  const existing = await listStatuses()
  const sortRaw = formData.get('sortOrder')
  const sortBlank = sortRaw == null || String(sortRaw).trim() === ''
  const nextSort =
    existing.reduce((max, row) => Math.max(max, row.sortOrder), -1) + 1
  const result = await createStatus({
    name: formData.get('name'),
    key: formData.get('key'),
    phase: formData.get('phase'),
    displayLabel: formData.get('displayLabel'),
    actionChip: formData.get('actionChip'),
    nextStepMessage: formData.get('nextStepMessage'),
    pageId: formData.get('pageId'),
    formDefinitionId: formData.get('formDefinitionId'),
    whoMayEdit: formData.get('whoMayEdit'),
    requiredFieldKeys: formData.get('requiredFieldKeys'),
    stepColor: formData.get('stepColor'),
    waitsForRequiredIcons: formData.get('waitsForRequiredIcons'),
    reminderTemplateId: formData.get('reminderTemplateId'),
    sortOrder: sortBlank ? nextSort : sortRaw,
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Status created.' }
}

export async function updateOnboardingStatusAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing status id.' }

  const result = await updateStatus(id, {
    name: formData.get('name'),
    key: formData.get('key'),
    phase: formData.get('phase'),
    displayLabel: formData.get('displayLabel'),
    actionChip: formData.get('actionChip'),
    nextStepMessage: formData.get('nextStepMessage'),
    pageId: formData.get('pageId'),
    formDefinitionId: formData.get('formDefinitionId'),
    whoMayEdit: formData.get('whoMayEdit'),
    requiredFieldKeys: formData.get('requiredFieldKeys'),
    stepColor: formData.get('stepColor'),
    waitsForRequiredIcons: formData.get('waitsForRequiredIcons'),
    reminderTemplateId: formData.get('reminderTemplateId'),
    sortOrder: formData.get('sortOrder'),
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Status saved.' }
}

/**
 * Approve one required icon. App admin / admin.onboarding edit only.
 * Empty Forms value writes nothing. One key does not approve the others.
 */
export async function approveOnboardingRequiredIconAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const userId = String(formData.get('userId') ?? '').trim()
  const fieldKey = String(formData.get('fieldKey') ?? '').trim()
  const formDefinitionId = String(formData.get('formDefinitionId') ?? '').trim()
  if (!userId) return { error: 'Missing person id.' }
  if (!fieldKey) return { error: 'Missing field key.' }
  if (!formDefinitionId) return { error: 'Missing form definition id.' }

  const viewer = await getAdminAccessViewer()
  const result = await approveRequiredIcon({
    userId,
    fieldKey,
    formDefinitionId,
    approvedByUserId: viewer.userId?.trim() || '',
  })
  if (!result.ok) return { error: result.error }
  if (!result.approval) {
    return { error: 'Cannot approve an empty value.' }
  }
  revalidateOnboardingAdmin(userId)
  return { ok: true, message: 'Icon approved.' }
}

/** Clear one required-icon approval mark. Same staff gate as approve. */
export async function clearOnboardingRequiredIconAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const userId = String(formData.get('userId') ?? '').trim()
  const fieldKey = String(formData.get('fieldKey') ?? '').trim()
  if (!userId) return { error: 'Missing person id.' }
  if (!fieldKey) return { error: 'Missing field key.' }

  const result = await clearRequiredIconApproval({ userId, fieldKey })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin(userId)
  return { ok: true, message: 'Approval cleared.' }
}

/**
 * When a status has no Forms definition, Create builds one through the Forms
 * public door, stores the id on the status, and returns it so the Edit dialog can open.
 */
export async function createOnboardingStatusFormAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const statusId = String(formData.get('statusId') ?? '').trim()
  if (!statusId) return { error: 'Missing status id.' }

  const existing = await getStatusById(statusId)
  if (!existing) return { error: 'Status not found.' }

  const already = existing.formDefinitionId.trim()
  if (already) {
    return { ok: true, formId: already, message: 'Form already linked.' }
  }

  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.forms)) {
    return { error: 'Forms is disabled. Enable it under Settings → Modules.' }
  }

  const statusName =
    String(formData.get('statusName') ?? '').trim() || existing.name || existing.key
  const label = `${statusName} form`.trim() || 'Onboarding form'

  let createdId: string
  try {
    const { createFormDefinition } = await import('@/modules/forms/api.server')
    const created = await createFormDefinition({
      label,
      preset: 'blank',
    })
    createdId = created.id
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Could not create form.',
    }
  }

  const result = await updateStatus(statusId, { formDefinitionId: createdId })
  if (!result.ok) return { error: result.error }

  revalidateOnboardingAdmin()
  revalidatePath('/admin/forms')
  revalidatePath(`/admin/forms/${createdId}`)
  return { ok: true, formId: createdId, message: 'Form created.' }
}

function readIdList(formData: FormData, name: string): string[] {
  const all = formData.getAll(name).map((value) => String(value ?? '').trim()).filter(Boolean)
  if (all.length > 0) return all
  return asEventTypeStringList(formData.get(name))
}

function eventTypeInputFromForm(formData: FormData) {
  return {
    label: formData.get('label'),
    key: formData.get('key'),
    enabled: formData.get('enabled'),
    templateId: formData.get('templateId'),
    formDefinitionId: formData.get('formDefinitionId'),
    dateFieldNames: formData.get('dateFieldNames'),
    activeStatusIds: readIdList(formData, 'activeStatusIds'),
    completedStatusIds: readIdList(formData, 'completedStatusIds'),
    sortOrder: formData.get('sortOrder'),
  }
}

export async function saveOnboardingSettingsAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const result = await saveOnboardingModuleSettings({
    inviteTemplateId: formData.get('inviteTemplateId'),
    emailFieldKey: formData.get('emailFieldKey'),
    nameFieldKey: formData.get('nameFieldKey'),
    phoneFieldKey: formData.get('phoneFieldKey'),
    driverCodeFieldKey: formData.get('driverCodeFieldKey'),
    stationFieldKey: formData.get('stationFieldKey'),
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Onboarding settings saved.' }
}

export async function createOnboardingEventTypeAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const result = await createEventType({
    ...eventTypeInputFromForm(formData),
    enabled: formData.get('enabled') ?? '1',
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Event type created.' }
}

export async function updateOnboardingEventTypeAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing event type id.' }
  const result = await updateEventType(id, eventTypeInputFromForm(formData))
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Event type saved.' }
}

export async function setOnboardingEventTypeEnabledAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing event type id.' }
  const enabled = String(formData.get('enabled') ?? '').trim() === '1'
  const result = await setEventTypeEnabled(id, enabled)
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: enabled ? 'Event type activated.' : 'Event type deactivated.' }
}

export async function deleteOnboardingEventTypeAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing event type id.' }
  const result = await deleteEventType(id)
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Event type deleted.' }
}

export async function createOnboardingDepotAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const result = await createDepot({
    name: formData.get('name'),
    address: formData.get('address'),
    sortOrder: formData.get('sortOrder'),
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Depot created.' }
}

export async function updateOnboardingDepotAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing depot id.' }
  const result = await updateDepot(id, {
    name: formData.get('name'),
    address: formData.get('address'),
    sortOrder: formData.get('sortOrder'),
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Depot saved.' }
}

export async function deleteOnboardingDepotAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing depot id.' }
  const result = await deleteDepot(id)
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Depot deleted.' }
}

export async function createOnboardingTagAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const result = await createTag({
    label: formData.get('label'),
    color: formData.get('color'),
    todo: formData.get('todo'),
    fade: formData.get('fade'),
    sortOrder: formData.get('sortOrder'),
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Tag created.' }
}

export async function updateOnboardingTagAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing tag id.' }
  const result = await updateTag(id, {
    label: formData.get('label'),
    color: formData.get('color'),
    todo: formData.get('todo'),
    fade: formData.get('fade'),
    sortOrder: formData.get('sortOrder'),
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Tag saved.' }
}

export async function deleteOnboardingTagAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing tag id.' }
  const result = await deleteTag(id)
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Tag deleted.' }
}

function readTileStatusIds(formData: FormData): string[] {
  const all = formData
    .getAll('statusIds')
    .map((value) => String(value ?? '').trim())
    .filter(Boolean)
  if (all.length > 0) return asDashboardTileStatusIdList(all)
  return asDashboardTileStatusIdList(formData.get('statusIds'))
}

export async function createOnboardingDashboardTileAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const result = await createDashboardTile({
    title: formData.get('title'),
    icon: formData.get('icon'),
    url: formData.get('url'),
    sortOrder: formData.get('sortOrder'),
    published: formData.get('published'),
    statusIds: readTileStatusIds(formData),
    staffOnly: formData.get('staffOnly'),
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Tile created.' }
}

export async function updateOnboardingDashboardTileAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing tile id.' }
  const result = await updateDashboardTile(id, {
    title: formData.get('title'),
    icon: formData.get('icon'),
    url: formData.get('url'),
    sortOrder: formData.get('sortOrder'),
    published: formData.get('published'),
    statusIds: readTileStatusIds(formData),
    staffOnly: formData.get('staffOnly'),
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Tile saved.' }
}

export async function deleteOnboardingDashboardTileAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing tile id.' }
  const result = await deleteDashboardTile(id)
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Tile deleted.' }
}

export async function updateOnboardingPersonStatusAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const userId = String(formData.get('userId') ?? '').trim()
  const statusId = String(formData.get('statusId') ?? '').trim()
  if (!userId) return { error: 'Missing person id.' }
  if (!statusId) return { error: 'Status is required.' }

  const result = await writeIdentityFacts(userId, { statusId })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin(userId)
  return { ok: true, message: 'Status updated.' }
}

export async function deleteOnboardingStatusAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing status id.' }
  const result = await deleteStatus(id)
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Status deleted.' }
}

/** Staff add an unlock edge (from status → opens to status). No graph canvas. */
export async function addOnboardingStatusUnlockAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const result = await addStatusUnlock({
    fromStatusId: formData.get('fromStatusId'),
    toStatusId: formData.get('toStatusId'),
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Unlock edge added.' }
}

/** Staff remove one unlock edge. */
export async function removeOnboardingStatusUnlockAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing unlock id.' }
  const result = await removeStatusUnlock(id)
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Unlock edge removed.' }
}

export async function reorderOnboardingStatusesAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const orderedIds = String(formData.get('orderedIds') ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)

  const result = await reorderStatuses(orderedIds)
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Status order saved.' }
}

const ONBOARDING_APPLY_RATE_LIMIT_MAX = 10
const ONBOARDING_APPLY_RATE_LIMIT_WINDOW_SEC = 60 * 60

/** Member write rate for status-form edits (driver home + person card). */
const ONBOARDING_STATUS_FORM_RATE_LIMIT_MAX = 30
const ONBOARDING_STATUS_FORM_RATE_LIMIT_WINDOW_SEC = 60 * 10

async function resolveStatusFormEditorViewer(): Promise<
  | { error: string }
  | { viewerUserId: string; isAppAdmin: boolean; hasOnboardingEdit: boolean }
> {
  const adminViewer = await getAdminAccessViewer()
  if (adminViewer.userId) {
    const hasOnboardingEdit = await viewerMayAccessAdminResource(
      adminViewer,
      'admin.onboarding',
      'edit',
    ).catch(() => false)
    if (adminViewer.isAppAdmin || hasOnboardingEdit) {
      return {
        viewerUserId: adminViewer.userId,
        isAppAdmin: Boolean(adminViewer.isAppAdmin),
        hasOnboardingEdit: Boolean(hasOnboardingEdit),
      }
    }
  }

  const appViewer = await getAccessViewer()
  if (!appViewer.userId) {
    return { error: 'Sign in to edit this form.' }
  }
  const hasOnboardingEdit = await viewerMayAccessAdminResource(
    appViewer,
    'admin.onboarding',
    'edit',
  ).catch(() => false)
  return {
    viewerUserId: appViewer.userId,
    isAppAdmin: Boolean(appViewer.isAppAdmin),
    hasOnboardingEdit: Boolean(hasOnboardingEdit),
  }
}

function collectApplyRawValues(
  formData: FormData,
  fields: FormFieldDef[],
): Record<string, string> {
  const values: Record<string, string> = {}
  for (const field of fields) {
    if (field.type === 'file' || field.type === 'captcha') {
      values[field.name] = ''
      continue
    }
    if (field.type === 'checkbox') {
      const raw = formData.get(field.name)
      values[field.name] = raw == null ? '' : String(raw)
    } else if (field.type === 'checkbox-group') {
      const all = formData
        .getAll(field.name)
        .map((v) => String(v).trim())
        .filter(Boolean)
      values[field.name] = all.join(',')
    } else if (field.type === 'hidden') {
      const raw = String(formData.get(field.name) ?? '').trim()
      values[field.name] = raw || (field.defaultValue ?? '')
    } else {
      values[field.name] = String(formData.get(field.name) ?? '').trim()
    }
  }

  for (const field of fields) {
    if (field.type !== 'file') continue
    const entry = formData.get(field.name)
    if (entry instanceof File && entry.size > 0) {
      values[field.name] = 'pending'
    }
  }

  return values
}

async function ingestApplyUploads(
  formData: FormData,
  fields: FormFieldDef[],
  values: Record<string, string>,
): Promise<{ error?: string }> {
  const { uploadFormAttachmentToMedia, validateFormUploadFile } = await import(
    '@/core/media/form-upload'
  )
  for (const field of fields) {
    if (field.type !== 'file') continue
    const entry = formData.get(field.name)
    if (!(entry instanceof File) || entry.size <= 0) {
      values[field.name] = ''
      continue
    }
    const checked = validateFormUploadFile({
      file: entry,
      accept: field.upload?.accept,
      maxSizeBytes: field.upload?.maxSizeBytes,
    })
    if (!checked.ok) {
      return { error: checked.error || `Could not accept ${field.label || field.name}.` }
    }
    const uploaded = await uploadFormAttachmentToMedia({
      file: entry,
      accept: field.upload?.accept,
      maxSizeBytes: field.upload?.maxSizeBytes,
      alt: field.label || field.name,
    })
    if (!uploaded.ok) {
      return { error: uploaded.error || `Could not upload ${field.label || field.name}.` }
    }
    values[field.name] = uploaded.mediaId
  }
  return {}
}

/**
 * Public applicant apply through the recruiting Forms definition.
 * Creates a Core user, stores the Forms submission, signs the person in,
 * and opens the driver home. Staff invite stays on name/email/phone.
 */
export async function applyOnboardingAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.onboarding)) {
    return { error: 'Onboarding is disabled.' }
  }

  const honeypot = String(formData.get('website') ?? '')
  if (honeypot.trim() !== '') {
    return { ok: true, message: 'Application received.' }
  }

  const limited = await getRateLimiter().consume(
    `onboarding-apply:${clientIp(await headers())}`,
    {
      limit: ONBOARDING_APPLY_RATE_LIMIT_MAX,
      windowSec: ONBOARDING_APPLY_RATE_LIMIT_WINDOW_SEC,
    },
  )
  if (!limited.ok) {
    return {
      error: `Too many applications. Try again in ${limited.retryAfterSec ?? 60}s.`,
    }
  }

  // Always use the recruiting status definition — never trust a client id.
  await ensureSeededStatuses()
  const recruiting = await getStatusByKey('recruiting')
  const definitionId = recruiting?.formDefinitionId?.trim() ?? ''
  if (!definitionId) {
    return { error: 'Recruiting form is not configured.' }
  }

  const loaded = await loadFormDefinition(definitionId)
  if (loaded.isFallback && loaded.source !== 'database') {
    return { error: 'Recruiting form definition was not found.' }
  }
  const fields = loaded.document.fields

  const rawValues = collectApplyRawValues(formData, fields)
  const precheck = evaluateAndValidateFields(fields, rawValues)
  if (precheck.error) return { error: precheck.error }

  const uploadError = await ingestApplyUploads(formData, fields, rawValues)
  if (uploadError.error) return { error: uploadError.error }

  const door = await applyPersonWithRuntime(rawValues, { isEnabled: true })

  if (!door.ok) return { error: 'Onboarding is disabled.' }
  if (!door.value.ok) return { error: door.value.error }

  redirect('/account/onboarding')
}

/**
 * Save the current-status Forms submission for a person.
 * Who may edit is stored on the status. Forms owns the row.
 * The client must not supply the Forms user id — the server resolves the subject.
 * When the helper refuses, this writes nothing.
 */
export async function saveOnboardingStatusFormAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.onboarding)) {
    return { error: 'Onboarding is disabled.' }
  }
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.forms)) {
    return { error: 'Forms is disabled.' }
  }

  const viewer = await resolveStatusFormEditorViewer()
  if ('error' in viewer) return { error: viewer.error }

  const limited = await getRateLimiter().consume(
    `onboarding-status-form:${viewer.viewerUserId}`,
    {
      limit: ONBOARDING_STATUS_FORM_RATE_LIMIT_MAX,
      windowSec: ONBOARDING_STATUS_FORM_RATE_LIMIT_WINDOW_SEC,
    },
  )
  if (!limited.ok) {
    return {
      error: `Too many saves. Try again in ${limited.retryAfterSec ?? 60}s.`,
    }
  }

  const requestedSubject = String(formData.get('subjectUserId') ?? '').trim()
  let subjectUserId = viewer.viewerUserId
  if (requestedSubject && requestedSubject !== viewer.viewerUserId) {
    if (!viewer.isAppAdmin && !viewer.hasOnboardingEdit) {
      return { error: 'You cannot edit this form.' }
    }
    subjectUserId = requestedSubject
  }

  const facts = await getIdentityFacts(subjectUserId).catch(() => null)
  const statusId = facts?.statusId?.trim() ?? ''
  if (!statusId) return { error: 'No onboarding status on this person.' }

  const status = await getStatusById(statusId).catch(() => null)
  if (!status) return { error: 'Status not found.' }

  const definitionId = status.formDefinitionId.trim()
  if (!definitionId) return { error: 'This status has no form.' }

  const allowed = mayEditStatusForm({
    audience: status.whoMayEdit,
    viewerUserId: viewer.viewerUserId,
    subjectUserId,
    isAppAdmin: viewer.isAppAdmin,
    hasOnboardingEdit: viewer.hasOnboardingEdit,
  })
  if (!allowed) {
    return { error: 'You cannot edit this form.' }
  }

  const loaded = await loadFormDefinition(definitionId)
  if (loaded.isFallback && loaded.source !== 'database') {
    return { error: 'Form definition was not found.' }
  }
  const fields = loaded.document.fields

  const rawValues = collectApplyRawValues(formData, fields)

  // Keep existing file Media ids when the editor did not upload a replacement.
  const latest = await listLatestFormSubmissionForUser(subjectUserId, definitionId).catch(
    () => null,
  )
  for (const field of fields) {
    if (field.type !== 'file') continue
    const entry = formData.get(field.name)
    if (entry instanceof File && entry.size > 0) continue
    const prior = latest?.payload?.[field.name]
    if (typeof prior === 'string' && prior.trim()) {
      rawValues[field.name] = prior.trim()
    } else if (prior != null && String(prior).trim()) {
      rawValues[field.name] = String(prior).trim()
    }
  }

  const precheck = evaluateAndValidateFields(fields, rawValues)
  if (precheck.error) return { error: precheck.error }

  const uploadError = await ingestApplyUploads(formData, fields, rawValues)
  if (uploadError.error) return { error: uploadError.error }

  // Restore prior Media ids for file fields that were not replaced by upload.
  for (const field of fields) {
    if (field.type !== 'file') continue
    const entry = formData.get(field.name)
    if (entry instanceof File && entry.size > 0) continue
    const prior = latest?.payload?.[field.name]
    if (typeof prior === 'string' && prior.trim()) {
      rawValues[field.name] = prior.trim()
    }
  }

  const payload = rawValues as FormSubmissionPayload

  if (latest) {
    const updated = await updateLatestFormSubmissionForUser(
      subjectUserId,
      definitionId,
      payload,
    )
    if (!updated) return { error: 'Could not update the form submission.' }
  } else {
    const created = await createFormSubmissionForUser(subjectUserId, definitionId, payload)
    if (!created) return { error: 'Could not save the form submission.' }
  }

  revalidatePath('/account/onboarding')
  revalidateOnboardingAdmin(subjectUserId)
  return { ok: true, message: 'Form saved.' }
}

export async function inviteOnboardingPersonAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const settings = await getSiteSettings()
  const enabled = isCatalogModuleEnabled(settings, MODULE_IDS.onboarding)

  const door = await invitePersonWithRuntime(
    {
      name: formData.get('name'),
      email: formData.get('email'),
      phone: formData.get('phone'),
    },
    { isEnabled: enabled, senderUserId: gate.session.user.id },
  )

  if (!door.ok) {
    return { error: 'Onboarding is disabled. Enable it under Settings → Modules.' }
  }
  if (!door.value.ok) return { error: door.value.error }

  revalidateOnboardingAdmin(door.value.userId)
  return {
    ok: true,
    message: `Invited ${door.value.name} — placed in recruiting.`,
    userId: door.value.userId,
  }
}

export async function createOnboardingEventAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const userId = String(formData.get('userId') ?? '').trim()
  if (!userId) return { error: 'Missing person id.' }

  const result = await createEvent(userId, {
    kind: formData.get('kind'),
    location: formData.get('location'),
    address: formData.get('address'),
    eventDate: formData.get('eventDate'),
    eventTime: formData.get('eventTime'),
    instructorUserId: formData.get('instructorUserId'),
    courierName: formData.get('courierName'),
    courierPhone: formData.get('courierPhone'),
    meetingMode: formData.get('meetingMode'),
    examUrl: formData.get('examUrl'),
    applicantResponse: formData.get('applicantResponse'),
    alsoTrial: formData.get('alsoTrial') === '1',
    requestedDates: formData.get('requestedDates'),
    requestedSubmissionId: formData.get('requestedSubmissionId'),
    dueNotice: formData.get('dueNotice') === '1',
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin(userId)
  return { ok: true, message: 'Event created.' }
}

export async function updateOnboardingEventAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const eventId = String(formData.get('eventId') ?? '').trim()
  const userId = String(formData.get('userId') ?? '').trim()
  if (!eventId) return { error: 'Missing event id.' }

  const result = await updateEvent(eventId, {
    kind: formData.get('kind'),
    location: formData.get('location'),
    address: formData.get('address'),
    eventDate: formData.get('eventDate'),
    eventTime: formData.get('eventTime'),
    instructorUserId: formData.get('instructorUserId'),
    courierName: formData.get('courierName'),
    courierPhone: formData.get('courierPhone'),
    meetingMode: formData.get('meetingMode'),
    examUrl: formData.get('examUrl'),
    applicantResponse: formData.get('applicantResponse'),
    alsoTrial: formData.get('alsoTrial') === '1',
    requestedDates: formData.get('requestedDates'),
    requestedSubmissionId: formData.get('requestedSubmissionId'),
    dueNotice: formData.get('dueNotice') === '1',
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin(userId || result.event.userId)
  return { ok: true, message: 'Event saved.' }
}

export async function deleteOnboardingEventAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const eventId = String(formData.get('eventId') ?? '').trim()
  const userId = String(formData.get('userId') ?? '').trim()
  if (!eventId) return { error: 'Missing event id.' }
  const result = await deleteEvent(eventId)
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin(userId || result.userId)
  return { ok: true, message: 'Event deleted.' }
}

export async function setOnboardingEventOutcomeAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const eventId = String(formData.get('eventId') ?? '').trim()
  const outcome = String(formData.get('outcome') ?? '').trim()
  if (!eventId) return { error: 'Missing event id.' }

  const result = await setEventOutcome(eventId, outcome, gate.session.user.id)
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin(result.event.userId)
  return { ok: true, message: `Outcome set to ${result.event.outcome}.` }
}

/**
 * Fill a one-shot confirmation draft from the event type’s Email Manager template.
 * Does not write the template or the mail log.
 */
export async function fillOnboardingEventConfirmationAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const kind = String(formData.get('kind') ?? '').trim()
  if (!kind) return { error: 'Missing event kind.' }

  const eventType = await getEventTypeByKey(kind)
  const templateId = (eventType?.templateId ?? '').trim()

  const instructorUserId = String(formData.get('instructorUserId') ?? '').trim()
  let trainerName = String(formData.get('courierName') ?? '').trim()
  let trainerPhone = String(formData.get('courierPhone') ?? '').trim()
  if (instructorUserId) {
    const { resolveInstructorContact } = await import('./training-store')
    const contact = await resolveInstructorContact(instructorUserId)
    if (contact) {
      trainerName = contact.name
      trainerPhone = contact.phone
    }
  }

  const door = await fillEventConfirmationWithRuntime(
    {
      templateId,
      personName: String(formData.get('personName') ?? ''),
      personEmail: String(formData.get('personEmail') ?? ''),
      depot: String(formData.get('location') ?? ''),
      date: String(formData.get('eventDate') ?? ''),
      time: String(formData.get('eventTime') ?? ''),
      address: String(formData.get('address') ?? ''),
      trainerName,
      trainerPhone,
      examUrl: String(formData.get('examUrl') ?? ''),
    },
    { isEnabled: true },
  )
  if (!door.ok) return { error: 'Onboarding is disabled.' }
  if (!door.value.ok) return { error: door.value.error }

  return {
    ok: true,
    message: 'Confirmation draft filled.',
    subject: door.value.draft.subject,
    body: door.value.draft.body,
    templateId: door.value.draft.templateId,
    toEmail: door.value.draft.toEmail,
  }
}

/**
 * Send the (possibly staff-edited) confirmation draft via Email Manager.
 * Mail log stores the filled text. Template row is unchanged.
 */
export async function sendOnboardingEventConfirmationAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const userId = String(formData.get('userId') ?? '').trim()
  const kind = String(formData.get('kind') ?? '').trim()
  if (!userId) return { error: 'Missing person id.' }
  if (!kind) return { error: 'Missing event kind.' }

  const eventType = await getEventTypeByKey(kind)
  const templateId = (
    String(formData.get('templateId') ?? '').trim() ||
    eventType?.templateId ||
    ''
  ).trim()

  const door = await sendEventConfirmationWithRuntime(
    {
      templateId,
      eventKind: kind,
      userId,
      toEmail: String(formData.get('toEmail') ?? formData.get('personEmail') ?? ''),
      subject: String(formData.get('subject') ?? ''),
      body: String(formData.get('body') ?? ''),
      senderUserId: gate.session.user.id,
      personName: String(formData.get('personName') ?? ''),
    },
    { isEnabled: true },
  )
  if (!door.ok) return { error: 'Onboarding is disabled.' }
  if (!door.value.ok) return { error: door.value.error }

  revalidateOnboardingAdmin(userId)
  return { ok: true, message: 'Confirmation sent.' }
}

export async function createOnboardingNoteAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const userId = String(formData.get('userId') ?? '').trim()
  const result = await createNote({
    userId,
    body: String(formData.get('body') ?? ''),
    authorUserId: gate.session.user.id,
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin(userId)
  return { ok: true, message: 'Note added.' }
}

export async function saveOnboardingFollowUpAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const userId = String(formData.get('userId') ?? '').trim()
  const tagIds = formData
    .getAll('tagIds')
    .map((value) => String(value ?? '').trim())
    .filter(Boolean)
  const result = await upsertFollowUp({
    id: String(formData.get('id') ?? ''),
    userId,
    tags: tagIds,
    note: String(formData.get('note') ?? ''),
    reminderStatus: String(formData.get('reminderStatus') ?? 'open'),
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin(userId)
  return { ok: true, message: 'Follow-up saved.' }
}

export async function createOnboardingCallAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const userId = String(formData.get('userId') ?? '').trim()
  const result = await createCall({
    userId,
    callAt: String(formData.get('callAt') ?? ''),
    done: formData.get('done') === '1',
    dueNotice: formData.get('dueNotice') === '1',
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin(userId)
  return { ok: true, message: 'Call logged.' }
}

export async function updateOnboardingCallAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const callId = String(formData.get('callId') ?? '').trim()
  const userId = String(formData.get('userId') ?? '').trim()
  if (!callId) return { error: 'Missing call id.' }

  const result = await updateCall(callId, {
    done: formData.get('done') === '1',
    dueNotice: formData.get('dueNotice') === '1',
    callAt: formData.has('callAt') ? String(formData.get('callAt') ?? '') : undefined,
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin(userId)
  return { ok: true, message: 'Call updated.' }
}

export async function seedOnboardingEmailStartersAction(
  _prev: OnboardingAdminActionState,
  _formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const result = await seedOnboardingEmailStarters()
  if (!result.ok) return { error: result.error || 'Could not seed email starters.' }
  revalidateOnboardingAdmin()
  return { ok: true, message: result.message }
}

export async function saveOnboardingTrainingReportAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const result = await saveTrainingReport({
    id: formData.get('id'),
    traineeUserId: formData.get('traineeUserId'),
    instructorUserId: formData.get('instructorUserId'),
    reportDate: formData.get('reportDate'),
    depotKey: formData.get('depotKey'),
    depotLabel: formData.get('depotLabel'),
    trainingDay: formData.get('trainingDay'),
    plate: formData.get('plate'),
    rounds: formData.get('rounds'),
    drove: formData.get('drove') === '1',
    status: formData.get('status'),
    passed: formData.get('passed'),
    note: formData.get('note'),
    checklist: parseChecklistFromForm(formData),
    actorUserId: gate.session.user.id,
  })
  if (!result.ok) return { error: result.error }

  const qualNote = result.qualificationCreated
    ? ' Qualification date recorded.'
    : result.report.passed === 'yes'
      ? ' Qualification already on file.'
      : ''
  revalidateOnboardingAdmin(result.report.traineeUserId)
  return {
    ok: true,
    message: `Training report saved.${qualNote} Status unchanged.`,
    userId: result.report.traineeUserId,
  }
}

export async function recordOnboardingQuizAttemptAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const result = await recordQuizAttempt({
    userId: formData.get('userId'),
    formDefinitionId: formData.get('formDefinitionId'),
    attemptId: formData.get('attemptId'),
    passed: formData.get('passed') === '1',
    resultNote: formData.get('resultNote'),
  })
  if (!result.ok) return { error: result.error }

  const qualNote = result.qualificationCreated
    ? ' Qualification date recorded.'
    : result.attempt.passed
      ? ' Qualification already on file.'
      : ' No qualification (fail).'
  revalidateOnboardingAdmin(result.attempt.userId)
  return {
    ok: true,
    message: `Quiz attempt recorded.${qualNote} Status unchanged.`,
    userId: result.attempt.userId,
  }
}

export async function saveOnboardingTrainerAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const result = await upsertTrainer({
    id: formData.get('id'),
    name: formData.get('name'),
    phone: formData.get('phone'),
    linkedUserId: formData.get('linkedUserId'),
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin()
  return { ok: true, message: 'Trainer saved.' }
}

export async function createOnboardingTrainerSlotAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const result = await createTrainerSlot({
    instructorUserId: formData.get('instructorUserId'),
    slotDate: formData.get('slotDate'),
    slotIndex: formData.get('slotIndex'),
    startTime: formData.get('startTime'),
    locationCode: formData.get('locationCode'),
    traineeUserId: formData.get('traineeUserId'),
    kind: formData.get('kind'),
    status: formData.get('status'),
    eventId: formData.get('eventId'),
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin(result.slot.traineeUserId || undefined)
  return { ok: true, message: 'Trainer slot created.' }
}

export async function updateOnboardingTrainerSlotAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const slotId = String(formData.get('slotId') ?? '').trim()
  if (!slotId) return { error: 'Missing trainer slot id.' }

  const result = await updateTrainerSlot(slotId, {
    instructorUserId: formData.get('instructorUserId'),
    slotDate: formData.get('slotDate'),
    slotIndex: formData.get('slotIndex'),
    startTime: formData.get('startTime'),
    locationCode: formData.get('locationCode'),
    traineeUserId: formData.get('traineeUserId'),
    kind: formData.get('kind'),
    status: formData.get('status'),
    eventId: formData.get('eventId'),
  })
  if (!result.ok) return { error: result.error }
  revalidateOnboardingAdmin(result.slot.traineeUserId || undefined)
  return { ok: true, message: 'Trainer slot saved.' }
}

export async function saveOnboardingValidUntilAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const userId = String(formData.get('userId') ?? '').trim()
  if (!userId) return { error: 'Missing user id.' }

  const result = await savePersonValidUntilDates({
    userId,
    drivingLicenceValidUntil: formData.get('drivingLicenceValidUntil'),
    healthBookletValidUntil: formData.get('healthBookletValidUntil'),
    contractValidUntil: formData.get('contractValidUntil'),
    drivingLicenceMediaId: formData.get('drivingLicenceMediaId'),
    healthBookletMediaId: formData.get('healthBookletMediaId'),
    contractMediaId: formData.get('contractMediaId'),
  })
  if (!result.ok) return { error: result.error }
  await syncPersonCardSignedContractSlot(userId).catch(() => undefined)
  revalidateOnboardingAdmin(userId)
  return { ok: true, message: 'Valid-until dates saved.', userId }
}

/**
 * Staff send a company contract from the person card.
 * Calls sendCompanyContract through loadModuleDoor('documents-api-server').
 * Documents off or disabled leaves the contract slot unchanged.
 */
export async function sendOnboardingCompanyContractAction(
  _prev: OnboardingAdminActionState,
  formData: FormData,
): Promise<OnboardingAdminActionState> {
  const gate = await requireOnboardingAdmin()
  if (gate.denied) return gate.denied

  const userId = String(formData.get('userId') ?? '').trim()
  if (!userId) return { error: 'Missing user id.' }

  const mediaId = String(formData.get('mediaId') ?? '').trim()
  if (!mediaId) return { error: 'Pick or upload a PDF through Media.' }

  const evId = String(
    formData.get('evId') ?? formData.get('ev_id') ?? '',
  ).trim()

  const result = await sendPersonCardCompanyContract({
    userId,
    templateId: String(formData.get('templateId') ?? ''),
    mediaId,
    title: String(formData.get('title') ?? ''),
    submissionId: String(formData.get('submissionId') ?? ''),
    address: String(formData.get('address') ?? ''),
    evId,
    createdBy: gate.session.user.id,
    signerEmail: String(formData.get('signerEmail') ?? ''),
    signerName: String(formData.get('signerName') ?? ''),
    companySignerEmail: String(formData.get('companySignerEmail') ?? ''),
    companySignerName: String(formData.get('companySignerName') ?? ''),
    authorized: true,
  })

  if (result.action === 'leave_unchanged') {
    return { error: result.error, userId }
  }

  revalidateOnboardingAdmin(userId)
  const envelope = result.envelopeId ? ` Envelope ${result.envelopeId}.` : ''
  const status = result.status ? ` Status ${result.status}.` : ''
  return {
    ok: true,
    message: `Sent.${envelope}${status}`,
    userId,
  }
}
