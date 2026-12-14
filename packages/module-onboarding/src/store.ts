/**
 * Onboarding status catalog + identity facts CRUD.
 * Seed statuses idempotently by key. Station picker reads Fleet when that door is on.
 */

import 'server-only'

import { asc, eq, ne, and, isNotNull } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'

import {
  sfOnboardingIdentityFacts,
  sfOnboardingOpenSteps,
  sfOnboardingRequiredApprovals,
  sfOnboardingStatuses,
  sfOnboardingStatusUnlocks,
} from '@/modules/onboarding/schema'
import { validateReminderTemplateBinding } from './email-binding-rules'
import {
  loadOnboardingStationCatalog,
  type FleetStationsDoorResult,
} from './station-catalog'
import type { PersonFormAnswerPayload } from './person-form-answers'
import {
  iconStatesForStatusKeys,
  mayApproveRequiredIcon,
  mayEnterStatusWaitingForIcons,
  normalizeRequiredFieldKeys,
  requiredIconsMoveBlockedError,
} from './required-icons'
import {
  isOnboardingFormEditorAudience,
  normalizeFormEditorAudience,
  type OnboardingFormEditorAudience,
} from './status-form-edit-rules'
import {
  isBookable,
  isOnboardingStatusPhase,
  statusListLabel,
  validateDriverCode,
  validateIdentityFields,
  validateStatusFields,
  validateStatusReorderIds,
  type IdentityFieldInput,
  type OnboardingStatusPhase,
  type StatusFieldInput,
} from './status-rules'
import { planEnsureSeededDashboardTiles } from './dashboard-tile-seed'
import { createDashboardTile, listDashboardTiles } from './dashboard-tile-store'
import { planEnsureSeededStatuses } from './status-seed'
import {
  openStatusIdsAfterEntering,
  statusIsUsedByUnlockEdge,
  statusUsedByUnlockEdgeError,
  unlockTargetsForStatus,
  validateStatusUnlockEdge,
} from './status-unlocks'
import type {
  OnboardingIdentityFacts,
  OnboardingOpenStepRecord,
  OnboardingRequiredApprovalRecord,
  OnboardingStationRecord,
  OnboardingStatusRecord,
  OnboardingStatusUnlockRecord,
} from './types'

function mapWhoMayEdit(raw: string | null | undefined): OnboardingFormEditorAudience {
  const value = normalizeFormEditorAudience(raw)
  return isOnboardingFormEditorAudience(value) ? value : 'both'
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '')}`
}

function mapPhase(raw: string | null | undefined): OnboardingStatusPhase {
  const value = (raw ?? '').trim()
  return isOnboardingStatusPhase(value) ? value : 'recruiting'
}

function mapStatus(row: typeof sfOnboardingStatuses.$inferSelect): OnboardingStatusRecord {
  const name = row.name?.trim() || ''
  const displayLabel = (row.displayLabel ?? '').trim() || name
  const phase = mapPhase(row.phase)
  return {
    id: row.id,
    key: row.key?.trim() || '',
    name,
    phase,
    displayLabel,
    actionChip: (row.actionChip ?? '').trim(),
    nextStepMessage: (row.nextStepMessage ?? '').trim(),
    pageId: (row.pageId ?? '').trim(),
    bookable: row.bookable === true || phase === 'active',
    formDefinitionId: (row.formDefinitionId ?? '').trim(),
    whoMayEdit: mapWhoMayEdit(row.whoMayEdit),
    requiredFieldKeys: normalizeRequiredFieldKeys(row.requiredFieldKeys),
    stepColor: (row.stepColor ?? '').trim(),
    waitsForRequiredIcons: row.waitsForRequiredIcons === true,
    reminderTemplateId: (row.reminderTemplateId ?? '').trim(),
    sortOrder:
      typeof row.sortOrder === 'number' && Number.isFinite(row.sortOrder)
        ? Math.floor(row.sortOrder)
        : 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mapRequiredApproval(
  row: typeof sfOnboardingRequiredApprovals.$inferSelect,
): OnboardingRequiredApprovalRecord {
  return {
    id: row.id,
    userId: row.userId?.trim() || '',
    fieldKey: row.fieldKey?.trim() || '',
    approvedByUserId: (row.approvedByUserId ?? '').trim(),
    approvedAt: row.approvedAt,
  }
}

function mapStatusUnlock(
  row: typeof sfOnboardingStatusUnlocks.$inferSelect,
): OnboardingStatusUnlockRecord {
  return {
    id: row.id,
    fromStatusId: row.fromStatusId?.trim() || '',
    toStatusId: row.toStatusId?.trim() || '',
    createdAt: row.createdAt,
  }
}

function mapOpenStep(
  row: typeof sfOnboardingOpenSteps.$inferSelect,
): OnboardingOpenStepRecord {
  return {
    id: row.id,
    userId: row.userId?.trim() || '',
    statusId: row.statusId?.trim() || '',
    createdAt: row.createdAt,
  }
}

async function emailTemplateExists(templateId: string): Promise<boolean> {
  const id = templateId.trim()
  if (!id) return false
  try {
    const { findEmailTemplateById } = await import('@/modules/email-manager/api.server')
    return Boolean(await findEmailTemplateById(id))
  } catch {
    return false
  }
}

/**
 * Resolve reminder binding for create/update.
 * Leaving recruiting clears the binding. Setting a reminder on a non-recruiting phase is refused.
 */
async function resolveReminderTemplateId(
  phase: OnboardingStatusPhase,
  input: StatusFieldInput & { reminderTemplateId?: unknown },
  existingReminderTemplateId: string,
): Promise<{ ok: true; value: string } | { ok: false; error: string }> {
  const leavingRecruiting = phase !== 'recruiting'
  const raw =
    input.reminderTemplateId !== undefined
      ? input.reminderTemplateId
      : existingReminderTemplateId
  const candidate = leavingRecruiting && input.reminderTemplateId === undefined ? '' : raw

  if (leavingRecruiting) {
    const trimmed = String(candidate ?? '').trim()
    if (trimmed && input.reminderTemplateId !== undefined) {
      return validateReminderTemplateBinding(phase, trimmed, () => true)
    }
    return { ok: true, value: '' }
  }

  const trimmed = String(candidate ?? '').trim()
  if (!trimmed) return { ok: true, value: '' }
  const exists = await emailTemplateExists(trimmed)
  return validateReminderTemplateBinding(phase, trimmed, () => exists)
}

export async function listStatuses(): Promise<OnboardingStatusRecord[]> {
  const rows = await db
    .select()
    .from(sfOnboardingStatuses)
    .orderBy(asc(sfOnboardingStatuses.sortOrder), asc(sfOnboardingStatuses.name))
  return rows.map(mapStatus)
}

export async function getStatusById(statusId: string): Promise<OnboardingStatusRecord | null> {
  const id = statusId.trim()
  if (!id) return null
  const rows = await db
    .select()
    .from(sfOnboardingStatuses)
    .where(eq(sfOnboardingStatuses.id, id))
    .limit(1)
  const row = rows[0]
  return row ? mapStatus(row) : null
}

export async function getStatusByKey(key: string): Promise<OnboardingStatusRecord | null> {
  const k = key.trim()
  if (!k) return null
  const rows = await db
    .select()
    .from(sfOnboardingStatuses)
    .where(eq(sfOnboardingStatuses.key, k))
    .limit(1)
  const row = rows[0]
  return row ? mapStatus(row) : null
}

/**
 * Ensure seeded statuses, PrimeOne unlock edges, and driver-home tiles exist.
 * Inserts missing keys / urls only — never rewrites an existing recruiting /
 * active row or an existing My requests / My items tile.
 * Idempotent: a second run inserts no status, no edge, and no tile.
 */
export async function ensureSeededStatuses(): Promise<OnboardingStatusRecord[]> {
  const existing = await listStatuses()
  const byKey = new Map(existing.map((row) => [row.key, row]))
  const keyById = new Map(existing.map((row) => [row.id, row.key]))
  const existingUnlocks = await listStatusUnlocks()
  const existingUnlockKeyPairs = existingUnlocks.flatMap((edge) => {
    const fromKey = keyById.get(edge.fromStatusId) ?? ''
    const toKey = keyById.get(edge.toStatusId) ?? ''
    if (!fromKey || !toKey) return []
    return [{ fromKey, toKey }]
  })

  const plan = planEnsureSeededStatuses({
    existingKeys: [...byKey.keys()],
    existingUnlockKeyPairs,
  })

  for (const seed of plan.statusesToInsert) {
    if (byKey.has(seed.key)) continue
    const created = await createStatus({
      key: seed.key,
      name: seed.name,
      phase: seed.phase,
      displayLabel: seed.name,
      actionChip: '',
      nextStepMessage: '',
      bookable: seed.bookable,
      formDefinitionId: seed.formDefinitionId,
      whoMayEdit: seed.whoMayEdit,
      requiredFieldKeys: [...seed.requiredFieldKeys],
      stepColor: '',
      waitsForRequiredIcons: seed.waitsForRequiredIcons,
      sortOrder: seed.sortOrder,
    })
    if (created.ok) byKey.set(created.status.key, created.status)
  }

  for (const edge of plan.unlockKeyPairsToInsert) {
    const from = byKey.get(edge.fromKey)
    const to = byKey.get(edge.toKey)
    if (!from || !to) continue
    await addStatusUnlock({ fromStatusId: from.id, toStatusId: to.id })
  }

  const existingTiles = await listDashboardTiles().catch(() => [])
  const tilePlan = planEnsureSeededDashboardTiles({
    existingUrls: existingTiles.map((tile) => tile.url),
    activeStatusId: byKey.get('active')?.id ?? '',
    maxSortOrder: existingTiles.reduce((max, tile) => Math.max(max, tile.sortOrder), -1),
  })
  for (const seed of tilePlan.tilesToInsert) {
    await createDashboardTile({
      title: seed.title,
      icon: seed.icon,
      url: seed.url,
      sortOrder: seed.sortOrder,
      published: seed.published,
      staffOnly: seed.staffOnly,
      statusIds: seed.statusIds,
    })
  }

  return [...byKey.values()].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
  )
}

export type StatusMutationResult =
  | { ok: true; status: OnboardingStatusRecord }
  | { ok: false; error: string }

export async function createStatus(
  input: StatusFieldInput & { reminderTemplateId?: unknown },
): Promise<StatusMutationResult> {
  const parsed = validateStatusFields(input)
  if (!parsed.ok) return parsed

  const clash = await getStatusByKey(parsed.values.key)
  if (clash) return { ok: false, error: `Status key “${parsed.values.key}” is already in use.` }

  const reminder = await resolveReminderTemplateId(parsed.values.phase, input, '')
  if (!reminder.ok) return reminder

  const id = newId('onb_status')
  await db.insert(sfOnboardingStatuses).values({
    id,
    key: parsed.values.key,
    name: parsed.values.name,
    phase: parsed.values.phase,
    displayLabel: parsed.values.displayLabel,
    actionChip: parsed.values.actionChip,
    nextStepMessage: parsed.values.nextStepMessage,
    pageId: parsed.values.pageId,
    bookable: parsed.values.bookable,
    formDefinitionId: parsed.values.formDefinitionId,
    whoMayEdit: parsed.values.whoMayEdit,
    requiredFieldKeys: parsed.values.requiredFieldKeys,
    stepColor: parsed.values.stepColor,
    waitsForRequiredIcons: parsed.values.waitsForRequiredIcons,
    reminderTemplateId: reminder.value,
    sortOrder: parsed.values.sortOrder,
  })
  const saved = await getStatusById(id)
  if (!saved) return { ok: false, error: 'Failed to create status.' }
  return { ok: true, status: saved }
}

export async function updateStatus(
  id: string,
  input: StatusFieldInput & { reminderTemplateId?: unknown },
): Promise<StatusMutationResult> {
  const statusId = id.trim()
  if (!statusId) return { ok: false, error: 'Missing status id.' }
  const existing = await getStatusById(statusId)
  if (!existing) return { ok: false, error: 'Status not found.' }

  const parsed = validateStatusFields(input, {
    name: existing.name,
    key: existing.key,
    phase: existing.phase,
    displayLabel: existing.displayLabel,
    actionChip: existing.actionChip,
    nextStepMessage: existing.nextStepMessage,
    pageId: existing.pageId,
    bookable: existing.bookable,
    formDefinitionId: existing.formDefinitionId,
    whoMayEdit: existing.whoMayEdit,
    requiredFieldKeys: existing.requiredFieldKeys,
    stepColor: existing.stepColor,
    waitsForRequiredIcons: existing.waitsForRequiredIcons,
    sortOrder: existing.sortOrder,
  })
  if (!parsed.ok) return parsed

  if (parsed.values.key !== existing.key) {
    const clash = await getStatusByKey(parsed.values.key)
    if (clash && clash.id !== statusId) {
      return { ok: false, error: `Status key “${parsed.values.key}” is already in use.` }
    }
  }

  const reminder = await resolveReminderTemplateId(
    parsed.values.phase,
    input,
    existing.reminderTemplateId,
  )
  if (!reminder.ok) return reminder

  await db
    .update(sfOnboardingStatuses)
    .set({
      key: parsed.values.key,
      name: parsed.values.name,
      phase: parsed.values.phase,
      displayLabel: parsed.values.displayLabel,
      actionChip: parsed.values.actionChip,
      nextStepMessage: parsed.values.nextStepMessage,
      pageId: parsed.values.pageId,
      bookable: parsed.values.bookable,
      formDefinitionId: parsed.values.formDefinitionId,
      whoMayEdit: parsed.values.whoMayEdit,
      requiredFieldKeys: parsed.values.requiredFieldKeys,
      stepColor: parsed.values.stepColor,
      waitsForRequiredIcons: parsed.values.waitsForRequiredIcons,
      reminderTemplateId: reminder.value,
      sortOrder: parsed.values.sortOrder,
      updatedAt: new Date(),
    })
    .where(eq(sfOnboardingStatuses.id, statusId))

  const saved = await getStatusById(statusId)
  if (!saved) return { ok: false, error: 'Failed to update status.' }
  return { ok: true, status: saved }
}

export async function deleteStatus(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const statusId = id.trim()
  if (!statusId) return { ok: false, error: 'Missing status id.' }
  const existing = await getStatusById(statusId)
  if (!existing) return { ok: false, error: 'Status not found.' }

  const inUse = await db
    .select({ userId: sfOnboardingIdentityFacts.userId })
    .from(sfOnboardingIdentityFacts)
    .where(eq(sfOnboardingIdentityFacts.statusId, statusId))
    .limit(1)
  if (inUse[0]) {
    return { ok: false, error: 'Status is in use by at least one person. Reassign them first.' }
  }

  const unlockEdges = await listStatusUnlocks()
  if (statusIsUsedByUnlockEdge({ statusId, edges: unlockEdges })) {
    return { ok: false, error: statusUsedByUnlockEdgeError() }
  }

  await db.delete(sfOnboardingStatuses).where(eq(sfOnboardingStatuses.id, statusId))
  return { ok: true }
}

/** All unlock edges (from → to). */
export async function listStatusUnlocks(): Promise<OnboardingStatusUnlockRecord[]> {
  const rows = await db
    .select()
    .from(sfOnboardingStatusUnlocks)
    .orderBy(asc(sfOnboardingStatusUnlocks.fromStatusId), asc(sfOnboardingStatusUnlocks.toStatusId))
  return rows.map(mapStatusUnlock)
}

export type StatusUnlockMutationResult =
  | { ok: true; unlock: OnboardingStatusUnlockRecord }
  | { ok: false; error: string }

/** Staff add an unlock edge. Self-edge, unknown status, and duplicate pairs are refused. */
export async function addStatusUnlock(input: {
  fromStatusId: unknown
  toStatusId: unknown
}): Promise<StatusUnlockMutationResult> {
  const statuses = await listStatuses()
  const existing = await listStatusUnlocks()
  const parsed = validateStatusUnlockEdge({
    fromStatusId: input.fromStatusId,
    toStatusId: input.toStatusId,
    knownStatusIds: statuses.map((row) => row.id),
    existingPairs: existing,
  })
  if (!parsed.ok) return parsed

  const id = newId('onb_unlock')
  await db.insert(sfOnboardingStatusUnlocks).values({
    id,
    fromStatusId: parsed.fromStatusId,
    toStatusId: parsed.toStatusId,
  })
  const rows = await db
    .select()
    .from(sfOnboardingStatusUnlocks)
    .where(eq(sfOnboardingStatusUnlocks.id, id))
    .limit(1)
  const saved = rows[0] ? mapStatusUnlock(rows[0]) : null
  if (!saved) return { ok: false, error: 'Failed to save unlock edge.' }
  return { ok: true, unlock: saved }
}

/** Staff remove one unlock edge by id. */
export async function removeStatusUnlock(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const unlockId = id.trim()
  if (!unlockId) return { ok: false, error: 'Missing unlock id.' }
  const rows = await db
    .select({ id: sfOnboardingStatusUnlocks.id })
    .from(sfOnboardingStatusUnlocks)
    .where(eq(sfOnboardingStatusUnlocks.id, unlockId))
    .limit(1)
  if (!rows[0]) return { ok: false, error: 'Unlock edge not found.' }
  await db.delete(sfOnboardingStatusUnlocks).where(eq(sfOnboardingStatusUnlocks.id, unlockId))
  return { ok: true }
}

/** Open steps for one person. */
export async function listOpenStepsForUser(
  userId: string,
): Promise<OnboardingOpenStepRecord[]> {
  const id = userId.trim()
  if (!id) return []
  const rows = await db
    .select()
    .from(sfOnboardingOpenSteps)
    .where(eq(sfOnboardingOpenSteps.userId, id))
    .orderBy(asc(sfOnboardingOpenSteps.createdAt))
  return rows.map(mapOpenStep)
}

/**
 * Ensure the given status ids are open for the person.
 * Existing opens stay; duplicates are skipped. Does not clear any open step.
 */
export async function ensureOpenStepsForUser(
  userId: string,
  statusIds: ReadonlyArray<string>,
): Promise<void> {
  const id = userId.trim()
  if (!id) return
  const existing = await listOpenStepsForUser(id)
  const have = new Set(existing.map((row) => row.statusId).filter(Boolean))
  const toInsert: string[] = []
  for (const raw of statusIds) {
    const statusId = String(raw ?? '').trim()
    if (!statusId || have.has(statusId)) continue
    have.add(statusId)
    toInsert.push(statusId)
  }
  if (toInsert.length === 0) return
  await db.insert(sfOnboardingOpenSteps).values(
    toInsert.map((statusId) => ({
      id: newId('onb_open'),
      userId: id,
      statusId,
    })),
  )
}

/** Persist drag-and-drop order as dense sort_order indexes (0..n). */
export async function reorderStatuses(
  orderedIds: string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const existing = await listStatuses()
  const checked = validateStatusReorderIds(
    orderedIds,
    existing.map((row) => row.id),
  )
  if (!checked.ok) return checked

  try {
    const now = new Date()
    await Promise.all(
      checked.ids.map((id, index) =>
        db
          .update(sfOnboardingStatuses)
          .set({ sortOrder: index, updatedAt: now })
          .where(eq(sfOnboardingStatuses.id, id)),
      ),
    )
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Could not reorder statuses.',
    }
  }
}

/**
 * Advanced must not static-import advanced — load Fleet through the Core door
 * slot (`loadModuleDoor('fleet-api')` → api.server `listStations`).
 * Same pattern as Onboarding → Documents.
 */
type FleetStationsDoor = {
  listStations: (opts?: {
    publishedOnly?: boolean
  }) => Promise<FleetStationsDoorResult>
}

async function loadFleetStationsDoor(): Promise<FleetStationsDoor | null> {
  try {
    const { loadModuleDoor } = await import('@/generated/module-registry.server')
    const door = await loadModuleDoor('fleet-api')
    if (!door || typeof door.listStations !== 'function') return null
    return door as unknown as FleetStationsDoor
  } catch {
    return null
  }
}

/**
 * Station / depot catalog for pickers.
 * Fleet on → published Fleet stations only. Fleet off / missing door → Onboarding depot list.
 * Thrown Fleet call → empty list (logged; no depot fallback). Does not import Fleet store/schema.
 */
export async function listStations(): Promise<OnboardingStationRecord[]> {
  return loadOnboardingStationCatalog({
    listFleetStations: async () => {
      const door = await loadFleetStationsDoor()
      if (!door) return { ok: false, reason: 'disabled' }
      return door.listStations({ publishedOnly: true })
    },
    listDepots: async () => {
      const { listDepots } = await import('./depot-store')
      return listDepots()
    },
  })
}

async function loadIdentityRow(
  userId: string,
): Promise<typeof sfOnboardingIdentityFacts.$inferSelect | null> {
  const id = userId.trim()
  if (!id) return null
  const rows = await db
    .select()
    .from(sfOnboardingIdentityFacts)
    .where(eq(sfOnboardingIdentityFacts.userId, id))
    .limit(1)
  return rows[0] ?? null
}

async function resolvePhoneFallback(userId: string): Promise<string> {
  try {
    const { getOwnProfileContact } = await import('@/modules/profiles/api.server')
    const contact = await getOwnProfileContact(userId)
    return contact?.phone?.trim() || ''
  } catch {
    return ''
  }
}

export async function getIdentityFacts(userId: string): Promise<OnboardingIdentityFacts | null> {
  const id = userId.trim()
  if (!id) return null
  const row = await loadIdentityRow(id)
  const phoneFact = (row?.phone ?? '').trim()
  const phone = phoneFact || (await resolvePhoneFallback(id))
  return {
    userId: id,
    statusId: (row?.statusId ?? '').trim(),
    driverCode: (row?.driverCode ?? '').trim(),
    phone,
    phoneFact,
    stationId: (row?.stationId ?? '').trim(),
    homeRunAllow: row?.homeRunAllow === true,
    homeRunFreeKm:
      typeof row?.homeRunFreeKm === 'number' && Number.isFinite(row.homeRunFreeKm)
        ? Math.floor(row.homeRunFreeKm)
        : 0,
    trainer: row?.trainer === true,
    clearquote: (row?.clearquote ?? '').trim(),
    createdAt: row?.createdAt ?? null,
    updatedAt: row?.updatedAt ?? null,
  }
}

export type IdentityMutationResult =
  | { ok: true; facts: OnboardingIdentityFacts }
  | { ok: false; error: string }

export async function writeIdentityFacts(
  userId: string,
  input: IdentityFieldInput,
): Promise<IdentityMutationResult> {
  const id = userId.trim()
  if (!id) return { ok: false, error: 'User id is required.' }

  const existing = await loadIdentityRow(id)
  const parsed = validateIdentityFields(input, {
    statusId: existing?.statusId ?? '',
    driverCode: existing?.driverCode ?? null,
    phone: existing?.phone ?? '',
    stationId: existing?.stationId ?? '',
    homeRunAllow: existing?.homeRunAllow ?? false,
    homeRunFreeKm: existing?.homeRunFreeKm ?? 0,
    trainer: existing?.trainer ?? false,
    clearquote: existing?.clearquote ?? '',
  })
  if (!parsed.ok) return parsed

  const previousStatusId = (existing?.statusId ?? '').trim()
  const nextStatusId = parsed.values.statusId
  const statusChanged = nextStatusId !== previousStatusId && Boolean(nextStatusId)

  if (nextStatusId) {
    const status = await getStatusById(nextStatusId)
    if (!status) return { ok: false, error: 'Status not found.' }

    // Wait gate lives here so invite / apply / admin all share it.
    if (statusChanged && status.waitsForRequiredIcons) {
      const keys = status.requiredFieldKeys
      let payload: Record<string, unknown> | null = null
      const definitionId = status.formDefinitionId.trim()
      if (definitionId && keys.length > 0) {
        try {
          const { listLatestFormSubmissionForUser } = await import(
            '@/modules/forms/api.server'
          )
          const latest = await listLatestFormSubmissionForUser(id, definitionId)
          payload = (latest?.payload as Record<string, unknown> | null) ?? null
        } catch {
          payload = null
        }
      }
      const approvals = await listRequiredApprovalsForUser(id)
      const approvedKeys = approvals.map((row) => row.fieldKey)
      const states = iconStatesForStatusKeys({
        requiredFieldKeys: keys,
        formDefinitionId: definitionId,
        payload: payload as PersonFormAnswerPayload | null,
        approvedFieldKeys: approvedKeys,
      })
      if (
        !mayEnterStatusWaitingForIcons({
          waitsForRequiredIcons: true,
          iconStates: states,
        })
      ) {
        return { ok: false, error: requiredIconsMoveBlockedError() }
      }
    }
  }

  if (parsed.values.driverCode) {
    const clash = await db
      .select({ userId: sfOnboardingIdentityFacts.userId })
      .from(sfOnboardingIdentityFacts)
      .where(
        and(
          eq(sfOnboardingIdentityFacts.driverCode, parsed.values.driverCode),
          ne(sfOnboardingIdentityFacts.userId, id),
          isNotNull(sfOnboardingIdentityFacts.driverCode),
        ),
      )
      .limit(1)
    if (clash[0]) {
      return { ok: false, error: `Driver code “${parsed.values.driverCode}” is already in use.` }
    }
  }

  const values = {
    statusId: parsed.values.statusId,
    driverCode: parsed.values.driverCode,
    phone: parsed.values.phone,
    stationId: parsed.values.stationId,
    homeRunAllow: parsed.values.homeRunAllow,
    homeRunFreeKm: parsed.values.homeRunFreeKm,
    trainer: parsed.values.trainer,
    clearquote: parsed.values.clearquote,
    updatedAt: new Date(),
  }

  if (existing) {
    await db
      .update(sfOnboardingIdentityFacts)
      .set(values)
      .where(eq(sfOnboardingIdentityFacts.userId, id))
  } else {
    await db.insert(sfOnboardingIdentityFacts).values({
      userId: id,
      ...values,
    })
  }

  // Entering a main step opens that step and its unlock targets. Previous opens stay.
  // Required-icon refusal above returns before this write, so no open step is added then.
  if (statusChanged && nextStatusId) {
    try {
      const previousOpen = await listOpenStepsForUser(id)
      const unlockEdges = await listStatusUnlocks()
      const toOpen = openStatusIdsAfterEntering({
        previousOpenStatusIds: previousOpen.map((row) => row.statusId),
        enteredStatusId: nextStatusId,
        unlockTargetStatusIds: unlockTargetsForStatus(nextStatusId, unlockEdges),
      })
      await ensureOpenStepsForUser(id, toOpen)
    } catch (error) {
      console.error('[onboarding] open steps after status enter failed', error)
    }
  }

  // Completed status for an event type → open events of that type become passed.
  // Never sets failed / no_show. Does not change the person’s status from the outcome.
  if (statusChanged) {
    try {
      const { applyCompletedStatusPassedOutcomes } = await import('./procedure-store')
      await applyCompletedStatusPassedOutcomes(id, parsed.values.statusId)
    } catch (error) {
      console.error('[onboarding] completed-status passed outcome failed', error)
    }
  }

  const facts = await getIdentityFacts(id)
  if (!facts) return { ok: false, error: 'Failed to save identity facts.' }
  return { ok: true, facts }
}

/**
 * Bookable for a user id. True only when that person's status flag is on.
 * Missing person or missing status → false. Vehicle access is not an argument.
 */
export async function isUserBookable(userId: string): Promise<boolean> {
  const facts = await getIdentityFacts(userId)
  if (!facts?.statusId) return false
  const status = await getStatusById(facts.statusId)
  return isBookable(status?.bookable === true)
}

/** List approval marks for a person. No Forms values. */
export async function listRequiredApprovalsForUser(
  userId: string,
): Promise<OnboardingRequiredApprovalRecord[]> {
  const id = userId.trim()
  if (!id) return []
  const rows = await db
    .select()
    .from(sfOnboardingRequiredApprovals)
    .where(eq(sfOnboardingRequiredApprovals.userId, id))
  return rows.map(mapRequiredApproval)
}

export type RequiredApprovalMutationResult =
  | { ok: true; approval: OnboardingRequiredApprovalRecord | null }
  | { ok: false; error: string }

/**
 * Approve one required icon when the Forms value is present.
 * Empty value → write nothing. Does not touch other keys.
 */
export async function approveRequiredIcon(input: {
  userId: string
  fieldKey: string
  formDefinitionId: string
  approvedByUserId: string
}): Promise<RequiredApprovalMutationResult> {
  const userId = input.userId.trim()
  const fieldKey = input.fieldKey.trim()
  const formDefinitionId = input.formDefinitionId.trim()
  const approvedByUserId = input.approvedByUserId.trim()
  if (!userId) return { ok: false, error: 'User id is required.' }
  if (!fieldKey) return { ok: false, error: 'Field key is required.' }
  if (!formDefinitionId) return { ok: false, error: 'Form definition id is required.' }

  let value: unknown
  try {
    const { listLatestFormSubmissionForUser } = await import('@/modules/forms/api.server')
    const latest = await listLatestFormSubmissionForUser(userId, formDefinitionId)
    const payload = latest?.payload
    value =
      payload && typeof payload === 'object' && Object.prototype.hasOwnProperty.call(payload, fieldKey)
        ? (payload as Record<string, unknown>)[fieldKey]
        : undefined
  } catch {
    return { ok: false, error: 'Could not load the form submission.' }
  }

  if (!mayApproveRequiredIcon(value as string | string[] | number | boolean | null | undefined)) {
    // Empty value: write nothing (success-shaped refusal without a mark).
    return { ok: true, approval: null }
  }

  const existing = await db
    .select()
    .from(sfOnboardingRequiredApprovals)
    .where(
      and(
        eq(sfOnboardingRequiredApprovals.userId, userId),
        eq(sfOnboardingRequiredApprovals.fieldKey, fieldKey),
      ),
    )
    .limit(1)

  const now = new Date()
  if (existing[0]) {
    await db
      .update(sfOnboardingRequiredApprovals)
      .set({
        approvedByUserId,
        approvedAt: now,
      })
      .where(eq(sfOnboardingRequiredApprovals.id, existing[0].id))
    const saved = await db
      .select()
      .from(sfOnboardingRequiredApprovals)
      .where(eq(sfOnboardingRequiredApprovals.id, existing[0].id))
      .limit(1)
    return { ok: true, approval: saved[0] ? mapRequiredApproval(saved[0]) : null }
  }

  const id = newId('onb_req_appr')
  await db.insert(sfOnboardingRequiredApprovals).values({
    id,
    userId,
    fieldKey,
    approvedByUserId,
    approvedAt: now,
  })
  const saved = await db
    .select()
    .from(sfOnboardingRequiredApprovals)
    .where(eq(sfOnboardingRequiredApprovals.id, id))
    .limit(1)
  return { ok: true, approval: saved[0] ? mapRequiredApproval(saved[0]) : null }
}

/** Clear one approval mark. Does not change Forms answers. */
export async function clearRequiredIconApproval(input: {
  userId: string
  fieldKey: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const userId = input.userId.trim()
  const fieldKey = input.fieldKey.trim()
  if (!userId) return { ok: false, error: 'User id is required.' }
  if (!fieldKey) return { ok: false, error: 'Field key is required.' }

  await db
    .delete(sfOnboardingRequiredApprovals)
    .where(
      and(
        eq(sfOnboardingRequiredApprovals.userId, userId),
        eq(sfOnboardingRequiredApprovals.fieldKey, fieldKey),
      ),
    )
  return { ok: true }
}

/** Re-export for callers that only need the pure check after loading status. */
export { isBookable, statusListLabel, validateDriverCode }
