'use server'

import { revalidatePath } from 'next/cache'

import {
  getAccessViewer,
  requireAdminArea,
  viewerMayAccessAdminResource,
} from '@/core/acl/access'
import { getRateLimiter } from '@/core/security/rate-limit'
import { MODULE_IDS, getSiteSettings, getSiteSettingsLive, isCatalogModuleEnabled } from '@/core/settings'
import { evaluateAndValidateFields, type FormFieldDef } from '@/modules/forms/api'
import { loadFormDefinition } from '@/modules/forms/api.server'

import {
  assignTicketInStore,
  addReplyOrNoteInStore,
  changeStatusInStore,
  getTicketById,
  listEntriesForTicket,
  listTicketsInStore,
  withdrawWorkwearInStore,
} from './entries-store'
import {
  DELAY_REPORT_KIND_KEY,
  isDelayDeskTab,
  planDelayDeskAfterStatusWrite,
  type DelayDeskTab,
} from './delay-desk'
import {
  createKind,
  deleteKind,
  ensureSeededKinds,
  getKindByKey,
  setKindEnabled,
  updateKind,
} from './kinds-store'
import { openTicketInStore } from './tickets-store'

export type SupportAdminActionState = {
  ok?: boolean
  error?: string
  message?: string
}

export type SupportOpenTicketActionState = {
  ok?: boolean
  error?: string
  message?: string
}

export type SupportStaffWriteState = {
  ok?: boolean
  error?: string
  message?: string
}

export type SupportDelayDeskActionState = {
  ok?: boolean
  error?: string
  confirmation?: string
  reportId?: string
  counts?: {
    submitted: number
    forwarded: number
    accepted: number
    rejected: number
    all: number
  }
  revision?: number
  leftTab?: boolean
  cards?: Array<{
    id: string
    kindKey: string
    status: string
    title: string
    subjectLabel: string
    createdAt: string
  }>
  cardPage?: number
  replacedCard?: {
    id: string
    kindKey: string
    status: string
    title: string
    subjectLabel: string
    createdAt: string
  } | null
  log?: Array<{
    id: string
    ticketId: string
    type: string
    body: string
    createdAt: string
  }>
  logPage?: number
  deskUrl?: string
}

const SUPPORT_OPEN_RATE_LIMIT_MAX = 20
const SUPPORT_OPEN_RATE_LIMIT_WINDOW_SEC = 60 * 10
const SUPPORT_WITHDRAW_RATE_LIMIT_MAX = 20
const SUPPORT_WITHDRAW_RATE_LIMIT_WINDOW_SEC = 60 * 10
const DELAY_DESK_PAGE_SIZE = 10

async function requireSupportEdit(): Promise<
  { ok: true; userId: string } | { ok: false; error: string }
> {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.support)) {
    return { ok: false, error: 'Support is disabled.' }
  }
  const session = await requireAdminArea('admin.support', 'edit')
  if (!session?.user?.id) {
    return { ok: false, error: 'Not allowed.' }
  }
  return { ok: true, userId: session.user.id }
}

function revalidateKinds() {
  revalidatePath('/admin/support/kinds')
}

function statusLabelsFromForm(formData: FormData) {
  return {
    new: String(formData.get('statusLabelNew') ?? ''),
    in_progress: String(formData.get('statusLabelInProgress') ?? ''),
    waiting: String(formData.get('statusLabelWaiting') ?? ''),
    done: String(formData.get('statusLabelDone') ?? ''),
    rejected: String(formData.get('statusLabelRejected') ?? ''),
  }
}

export async function ensureSupportKindsAction(): Promise<SupportAdminActionState> {
  const gate = await requireSupportEdit()
  if (!gate.ok) return { error: gate.error }
  await ensureSeededKinds()
  revalidateKinds()
  return { ok: true, message: 'Kinds seeded.' }
}

export async function createSupportKindAction(
  _prev: SupportAdminActionState,
  formData: FormData,
): Promise<SupportAdminActionState> {
  const gate = await requireSupportEdit()
  if (!gate.ok) return { error: gate.error }

  const result = await createKind({
    key: formData.get('key'),
    label: formData.get('label'),
    enabled: formData.get('enabled') === 'on' || formData.get('enabled') === 'true',
    formDefinitionId: formData.get('formDefinitionId'),
    whoMayOpen: formData.get('whoMayOpen'),
    dueHours: formData.get('dueHours'),
    statusLabels: statusLabelsFromForm(formData),
    templateReceivedId: formData.get('templateReceivedId'),
    templateAnsweredId: formData.get('templateAnsweredId'),
    templateClosedId: formData.get('templateClosedId'),
    sortOrder: formData.get('sortOrder'),
  })
  if (!result.ok) return { error: result.error }
  revalidateKinds()
  return { ok: true, message: 'Kind created.' }
}

export async function updateSupportKindAction(
  _prev: SupportAdminActionState,
  formData: FormData,
): Promise<SupportAdminActionState> {
  const gate = await requireSupportEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing kind id.' }

  const result = await updateKind(id, {
    label: formData.get('label'),
    enabled: formData.get('enabled') === 'on' || formData.get('enabled') === 'true',
    formDefinitionId: formData.get('formDefinitionId'),
    whoMayOpen: formData.get('whoMayOpen'),
    dueHours: formData.get('dueHours'),
    statusLabels: statusLabelsFromForm(formData),
    templateReceivedId: formData.get('templateReceivedId'),
    templateAnsweredId: formData.get('templateAnsweredId'),
    templateClosedId: formData.get('templateClosedId'),
    sortOrder: formData.get('sortOrder'),
  })
  if (!result.ok) return { error: result.error }
  revalidateKinds()
  return { ok: true, message: 'Kind saved.' }
}

export async function deactivateSupportKindAction(
  _prev: SupportAdminActionState,
  formData: FormData,
): Promise<SupportAdminActionState> {
  const gate = await requireSupportEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing kind id.' }
  const result = await setKindEnabled(id, false)
  if (!result.ok) return { error: result.error }
  revalidateKinds()
  return { ok: true, message: 'Kind deactivated.' }
}

export async function activateSupportKindAction(
  _prev: SupportAdminActionState,
  formData: FormData,
): Promise<SupportAdminActionState> {
  const gate = await requireSupportEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing kind id.' }
  const result = await setKindEnabled(id, true)
  if (!result.ok) return { error: result.error }
  revalidateKinds()
  return { ok: true, message: 'Kind activated.' }
}

export async function deleteSupportKindAction(
  _prev: SupportAdminActionState,
  formData: FormData,
): Promise<SupportAdminActionState> {
  const gate = await requireSupportEdit()
  if (!gate.ok) return { error: gate.error }

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing kind id.' }
  const result = await deleteKind(id)
  if (!result.ok) return { error: result.error }
  revalidateKinds()
  return { ok: true, message: 'Kind deleted.' }
}

function collectTicketRawValues(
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

async function ingestTicketUploads(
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
 * Open a request for the signed-in user (pack action).
 * Same write path as the public door openTicket (openTicketInStore).
 * Member cannot post someone else’s user id. App admin / admin.support edit
 * may open for another person (requester = that person, opener = staff).
 * Rate-limits the member open. Does not call getMailer().
 * Shift-change open calls Fleet getShift inside the store; refuse writes nothing.
 */
export async function openSupportTicketAction(
  _prev: SupportOpenTicketActionState,
  formData: FormData,
): Promise<SupportOpenTicketActionState> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.support)) {
    return { error: 'Support is disabled.' }
  }
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.forms)) {
    return { error: 'Forms is disabled.' }
  }

  const viewer = await getAccessViewer()
  const openerUserId = viewer.userId?.trim() ?? ''
  if (!openerUserId) {
    return { error: 'Sign in to open a request.' }
  }

  const isStaff =
    Boolean(viewer.isAppAdmin) ||
    (await viewerMayAccessAdminResource(viewer, 'admin.support', 'edit').catch(() => false))

  const limited = await getRateLimiter().consume(`support-open:${openerUserId}`, {
    limit: SUPPORT_OPEN_RATE_LIMIT_MAX,
    windowSec: SUPPORT_OPEN_RATE_LIMIT_WINDOW_SEC,
  })
  if (!limited.ok) {
    return {
      error: `Too many requests. Try again in ${limited.retryAfterSec ?? 60}s.`,
    }
  }

  const kindKey = String(formData.get('kindKey') ?? '').trim()
  if (!kindKey) return { error: 'Choose a request kind.' }

  const kind = await getKindByKey(kindKey)
  if (!kind) return { error: 'Unknown request kind.' }

  const requestedRequester = String(formData.get('requesterUserId') ?? '').trim()
  let requesterUserId = openerUserId
  if (requestedRequester && requestedRequester !== openerUserId) {
    if (!isStaff) {
      return { error: 'You cannot open a request for another person.' }
    }
    requesterUserId = requestedRequester
  }

  const definitionId = kind.formDefinitionId.trim()
  if (!definitionId) return { error: 'This request kind has no form.' }

  const loaded = await loadFormDefinition(definitionId)
  if (loaded.isFallback && loaded.source !== 'database') {
    return { error: 'This request form was not found.' }
  }
  const fields = loaded.document.fields

  const rawValues = collectTicketRawValues(formData, fields)
  const precheck = evaluateAndValidateFields(fields, rawValues)
  if (precheck.error) return { error: precheck.error }

  const uploadError = await ingestTicketUploads(formData, fields, rawValues)
  if (uploadError.error) return { error: uploadError.error }

  const result = await openTicketInStore({
    kindKey,
    fields,
    rawValues,
    openerUserId,
    requesterUserId,
    isStaff,
  })
  if (!result.ok) return { error: result.error }

  revalidatePath('/account/requests')
  return { ok: true, message: 'Request opened.' }
}

async function requireSupportStaffEdit(): Promise<
  { ok: true; userId: string } | { ok: false; error: string }
> {
  const settings = await getSiteSettingsLive()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.support)) {
    return { ok: false, error: 'Support is disabled.' }
  }
  const viewer = await getAccessViewer()
  const userId = viewer.userId?.trim() ?? ''
  if (!userId) return { ok: false, error: 'Not allowed.' }
  const allowed =
    Boolean(viewer.isAppAdmin) ||
    (await viewerMayAccessAdminResource(viewer, 'admin.support', 'edit').catch(() => false))
  if (!allowed) return { ok: false, error: 'Not allowed.' }
  return { ok: true, userId }
}

function revalidateSupportSurfaces(ticketId?: string) {
  revalidatePath('/admin/support')
  revalidatePath('/admin/support/delay')
  revalidatePath('/account/requests')
  if (ticketId) revalidatePath(`/admin/support/${ticketId}`)
}

function parseMediaIdsJson(raw: FormDataEntryValue | null): string[] {
  if (raw == null || raw === '') return []
  try {
    const parsed = JSON.parse(String(raw))
    if (!Array.isArray(parsed)) return []
    return parsed.map((id) => String(id ?? '').trim()).filter(Boolean)
  } catch {
    return []
  }
}

/** Staff reply (public). Member refused — no entry written. */
export async function supportReplyAction(
  _prev: SupportStaffWriteState,
  formData: FormData,
): Promise<SupportStaffWriteState> {
  const gate = await requireSupportStaffEdit()
  if (!gate.ok) return { error: gate.error }

  const ticketId = String(formData.get('ticketId') ?? '').trim()
  if (!ticketId) return { error: 'Missing request id.' }

  const result = await addReplyOrNoteInStore({
    ticketId,
    authorUserId: gate.userId,
    type: 'reply',
    body: formData.get('body'),
    mediaIds: parseMediaIdsJson(formData.get('mediaIdsJson')),
    isStaff: true,
  })
  if (!result.ok) return { error: result.error }
  revalidateSupportSurfaces(ticketId)
  return { ok: true, message: 'Reply posted.' }
}

/** Staff internal note. Member refused — no entry written. */
export async function supportNoteAction(
  _prev: SupportStaffWriteState,
  formData: FormData,
): Promise<SupportStaffWriteState> {
  const gate = await requireSupportStaffEdit()
  if (!gate.ok) return { error: gate.error }

  const ticketId = String(formData.get('ticketId') ?? '').trim()
  if (!ticketId) return { error: 'Missing request id.' }

  const result = await addReplyOrNoteInStore({
    ticketId,
    authorUserId: gate.userId,
    type: 'note',
    body: formData.get('body'),
    mediaIds: parseMediaIdsJson(formData.get('mediaIdsJson')),
    isStaff: true,
  })
  if (!result.ok) return { error: result.error }
  revalidateSupportSurfaces(ticketId)
  return { ok: true, message: 'Note saved.' }
}

/** Staff status change. Reject with empty reason writes nothing. */
export async function supportStatusAction(
  _prev: SupportStaffWriteState,
  formData: FormData,
): Promise<SupportStaffWriteState> {
  const gate = await requireSupportStaffEdit()
  if (!gate.ok) return { error: gate.error }

  const ticketId = String(formData.get('ticketId') ?? '').trim()
  if (!ticketId) return { error: 'Missing request id.' }

  const result = await changeStatusInStore({
    ticketId,
    authorUserId: gate.userId,
    nextStatus: formData.get('status'),
    reason: formData.get('reason'),
    isStaff: true,
  })
  if (!result.ok) return { error: result.error }
  revalidateSupportSurfaces(ticketId)
  return { ok: true, message: 'Status updated.' }
}

/** Staff assign. Empty assignee is unassigned. */
export async function supportAssignAction(
  _prev: SupportStaffWriteState,
  formData: FormData,
): Promise<SupportStaffWriteState> {
  const gate = await requireSupportStaffEdit()
  if (!gate.ok) return { error: gate.error }

  const ticketId = String(formData.get('ticketId') ?? '').trim()
  if (!ticketId) return { error: 'Missing request id.' }

  const result = await assignTicketInStore({
    ticketId,
    authorUserId: gate.userId,
    assigneeUserId: formData.get('assigneeUserId'),
    isStaff: true,
  })
  if (!result.ok) return { error: result.error }
  revalidateSupportSurfaces(ticketId)
  return { ok: true, message: 'Assignee updated.' }
}

/**
 * Requester withdraw of own workwear while new.
 * Rate-limited. Any other kind / not-new refused. Writes status entry.
 */
export async function withdrawSupportWorkwearAction(
  _prev: SupportOpenTicketActionState,
  formData: FormData,
): Promise<SupportOpenTicketActionState> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.support)) {
    return { error: 'Support is disabled.' }
  }

  const viewer = await getAccessViewer()
  const sessionUserId = viewer.userId?.trim() ?? ''
  if (!sessionUserId) return { error: 'Sign in to withdraw a request.' }

  const limited = await getRateLimiter().consume(`support-withdraw:${sessionUserId}`, {
    limit: SUPPORT_WITHDRAW_RATE_LIMIT_MAX,
    windowSec: SUPPORT_WITHDRAW_RATE_LIMIT_WINDOW_SEC,
  })
  if (!limited.ok) {
    return {
      error: `Too many requests. Try again in ${limited.retryAfterSec ?? 60}s.`,
    }
  }

  const ticketId = String(formData.get('ticketId') ?? '').trim()
  if (!ticketId) return { error: 'Missing request id.' }

  const result = await withdrawWorkwearInStore({
    ticketId,
    sessionUserId,
  })
  if (!result.ok) return { error: result.error }

  revalidatePath('/account/requests')
  return { ok: true, message: 'Request withdrawn.' }
}

/**
 * Delay desk status write. Stays on the desk (no redirect).
 * Reply carries confirmation, report id, five counts, revision, cards/log, desk URL.
 */
export async function supportDelayDeskStatusAction(
  _prev: SupportDelayDeskActionState,
  formData: FormData,
): Promise<SupportDelayDeskActionState> {
  const gate = await requireSupportStaffEdit()
  if (!gate.ok) return { error: gate.error }

  const ticketId = String(formData.get('ticketId') ?? '').trim()
  if (!ticketId) return { error: 'Missing report id.' }

  const ticket = await getTicketById(ticketId)
  if (!ticket) return { error: 'Report not found.' }
  if (ticket.kindKey !== DELAY_REPORT_KIND_KEY) {
    return { error: 'Not a delay report.' }
  }

  const nextStatus = String(formData.get('status') ?? '').trim()
  const result = await changeStatusInStore({
    ticketId,
    authorUserId: gate.userId,
    nextStatus,
    reason: formData.get('reason'),
    isStaff: true,
  })
  if (!result.ok) return { error: result.error }

  const tabRaw = String(formData.get('tab') ?? 'all').trim()
  const tab: DelayDeskTab = isDelayDeskTab(tabRaw) ? tabRaw : 'all'
  const pageSize = Number(formData.get('pageSize') ?? DELAY_DESK_PAGE_SIZE) || DELAY_DESK_PAGE_SIZE
  const cardPage = Number(formData.get('page') ?? 1) || 1
  const logPage = Number(formData.get('logPage') ?? 1) || 1
  const previousRevision = Number(formData.get('revision') ?? 0) || 0

  const allTickets = await listTicketsInStore()
  const delayTickets = allTickets.filter((row) => row.kindKey === DELAY_REPORT_KIND_KEY)
  const logEntries = await listEntriesForTicket(ticketId)

  const planned = planDelayDeskAfterStatusWrite({
    tab,
    pageSize,
    cardPage,
    logPage,
    previousRevision,
    tickets: delayTickets,
    reportId: ticketId,
    nextStatus: result.ticket.status,
    logEntries: logEntries.map((entry) => ({
      id: entry.id,
      ticketId: entry.ticketId,
      type: entry.type,
      body: entry.body,
      createdAt: entry.createdAt,
    })),
  })

  const cardMap = new Map(delayTickets.map((row) => [row.id, row]))
  const toCard = (id: string) => {
    const row = cardMap.get(id)
    if (!row) return null
    return {
      id: row.id,
      kindKey: row.kindKey,
      status: row.status,
      title: row.title,
      subjectLabel: row.subjectLabel,
      createdAt: row.createdAt.toISOString(),
    }
  }

  revalidateSupportSurfaces(ticketId)

  return {
    ok: true,
    confirmation: planned.confirmation,
    reportId: planned.reportId,
    counts: planned.counts,
    revision: planned.revision,
    leftTab: planned.leftTab,
    cards: planned.cards
      .map((c) => toCard(c.id))
      .filter((c): c is NonNullable<typeof c> => c != null),
    cardPage: planned.cardPage,
    replacedCard: planned.replacedCard ? toCard(planned.replacedCard.id) : null,
    log: planned.log.map((entry) => ({
      id: entry.id,
      ticketId: entry.ticketId,
      type: entry.type,
      body: entry.body,
      createdAt: entry.createdAt.toISOString(),
    })),
    logPage: planned.logPage,
    deskUrl: planned.deskUrl,
  }
}
