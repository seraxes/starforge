import React from 'react'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import {
  getAdminAccessViewer,
  viewerMayAccessAdminResource,
} from '@/core/acl/access'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import type { FormFieldDef } from '@/modules/forms/api'
import {
  listLatestFormSubmissionForUser,
  loadFormDefinition,
} from '@/modules/forms/api.server'

import { ensureSeededEventTypes, listEventTypes } from '../event-type-store'
import {
  buildPersonFormAnswerBlock,
  personFormDefinitionIdIsBound,
  type PersonFormAnswerBlock,
  type PersonFormAnswerPayload,
} from '../person-form-answers'
import { syncPersonCardSignedContractSlot } from '../company-contract-signed-slot-store'
import { getPersonCard } from '../procedure-store'
import {
  buildRequiredIconRows,
  requiredIconsProgress,
  type RequiredIconRow,
} from '../required-icons'
import { mayEditStatusForm } from '../status-form-edit-rules'
import {
  ensureSeededStatuses,
  listOpenStepsForUser,
  listRequiredApprovalsForUser,
  listStatuses,
} from '../store'
import { statusListLabel } from '../status-rules'
import { personCardStepStatusIds } from '../status-unlocks'
import { ensureSeededTags, listTags } from '../tag-store'
import { listInstructorPeople } from '../training-store'
import { PersonManager } from './person-manager'

export const metadata = {
  title: 'Person — Onboarding — Starforge',
  description:
    'Onboarding person card: Forms answers (filled or missing), valid-until dates, events, notes, follow-up, calls, mail log.',
}

type Params = Promise<{ userId: string }>

/** product:onboarding — person card with procedure stack. */
export default async function OnboardingPersonPage({ params }: { params: Params }) {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.onboarding)) {
    redirect('/admin/settings')
  }

  const { userId: raw } = await params
  const userId = decodeURIComponent(raw || '').trim()
  if (!userId) notFound()

  await syncPersonCardSignedContractSlot(userId).catch(() => undefined)
  const card = await getPersonCard(userId)
  if (!card.worker) notFound()

  const statuses = await ensureSeededStatuses().catch(async () => listStatuses())
  const statusOptions = statuses.map((status) => ({
    id: status.id,
    label: statusListLabel(status) || status.name || status.key || status.id,
  }))
  const tags = await ensureSeededTags().catch(() => listTags())
  const tagOptions = tags.map((tag) => ({
    id: tag.id,
    label: tag.label,
    color: tag.color,
    todo: tag.todo,
    fade: tag.fade,
  }))

  const eventTypes = await ensureSeededEventTypes().catch(() => listEventTypes().catch(() => []))
  const kindOptions = eventTypes.map((row) => ({
    key: row.key,
    label: row.label,
    enabled: row.enabled,
    templateId: row.templateId,
  }))
  const instructors = await listInstructorPeople().catch(() => [])

  const currentStatus = statuses.find((status) => status.id === card.worker!.statusId)
  const openSteps = await listOpenStepsForUser(userId).catch(() => [])
  const stepIds = personCardStepStatusIds({
    mainStatusId: card.worker!.statusId,
    openStatusIds: openSteps.map((row) => row.statusId),
  })
  const statusById = new Map(statuses.map((status) => [status.id, status] as const))
  function labelForStatusId(statusId: string): string {
    const status = statusById.get(statusId)
    if (!status) return statusId
    return statusListLabel(status) || status.name || status.key || statusId
  }
  const openStepRows = [
    ...(stepIds.mainStatusId
      ? [
          {
            statusId: stepIds.mainStatusId,
            label: labelForStatusId(stepIds.mainStatusId),
            isMain: true as const,
          },
        ]
      : []),
    ...stepIds.otherOpenStatusIds.map((statusId) => ({
      statusId,
      label: labelForStatusId(statusId),
      isMain: false as const,
    })),
  ]
  const formAnswerBlocks = await loadPersonFormAnswerBlocks({
    userId,
    statusSteps: openStepRows.map((row) => {
      const status = statusById.get(row.statusId)
      return {
        statusId: row.statusId,
        formDefinitionId: status?.formDefinitionId ?? '',
        sourceLabel: row.label,
        isMainStep: row.isMain,
      }
    }),
    eventKindsOnCard: card.events.map((event) => event.kind),
    eventTypes: eventTypes.map((row) => ({
      key: row.key,
      label: row.label,
      formDefinitionId: row.formDefinitionId,
    })),
  })

  const statusFormEditor = await loadPersonStatusFormEditor({
    userId,
    status: currentStatus
      ? {
          formDefinitionId: currentStatus.formDefinitionId,
          whoMayEdit: currentStatus.whoMayEdit,
        }
      : null,
  })

  const requiredIcons = await loadPersonRequiredIcons({
    userId,
    statuses: statuses.map((row) => ({
      waitsForRequiredIcons: row.waitsForRequiredIcons,
      formDefinitionId: row.formDefinitionId,
      requiredFieldKeys: row.requiredFieldKeys,
    })),
  })

  const documentsEnabled = isCatalogModuleEnabled(settings, MODULE_IDS.documents)
  const documentsHref = `/admin/documents?subjectKind=onboarding&subjectId=${encodeURIComponent(userId)}`

  return (
    <section className="admin-section admin-layouts-full">
      <h2>{card.worker.name || card.worker.email}</h2>
      <p className="lede admin-lede">
        <Link href="/admin/onboarding">← People</Link>
        {' · '}
        Status: <strong>{card.worker.statusName || card.worker.statusKey || '—'}</strong>
        {card.worker.phone ? ` · ${card.worker.phone}` : ''}
        {card.worker.driverCode ? ` · code ${card.worker.driverCode}` : ''}
        {' · '}
        {card.worker.email}
        {documentsEnabled ? (
          <>
            {' · '}
            <Link href={documentsHref}>Documents</Link>
          </>
        ) : null}
      </p>
      <PersonManager
        userId={userId}
        personName={card.worker.name || ''}
        personEmail={card.worker.email || ''}
        statusId={card.worker.statusId}
        statusOptions={statusOptions}
        openSteps={openStepRows}
        tagOptions={tagOptions}
        formAnswerBlocks={formAnswerBlocks}
        statusFormEditor={statusFormEditor}
        requiredIcons={requiredIcons.rows}
        requiredIconsApproved={requiredIcons.approved}
        requiredIconsTotal={requiredIcons.total}
        events={card.events.map((e) => ({
          id: e.id,
          kind: e.kind,
          location: e.location,
          address: e.address,
          eventDate: e.eventDate,
          eventTime: e.eventTime,
          instructorUserId: e.instructorUserId,
          courierName: e.courierName,
          courierPhone: e.courierPhone,
          meetingMode: e.meetingMode,
          examUrl: e.examUrl,
          applicantResponse: e.applicantResponse,
          outcome: e.outcome,
          alsoTrial: e.alsoTrial,
          requestedDates: e.requestedDates,
          requestedSubmissionId: e.requestedSubmissionId,
          dueNotice: e.dueNotice,
        }))}
        notes={card.notes.map((n) => ({
          id: n.id,
          body: n.body,
          authorUserId: n.authorUserId,
          createdAt: n.createdAt.toISOString(),
        }))}
        followUps={card.followUps.map((f) => ({
          id: f.id,
          tags: f.tags,
          note: f.note,
          reminderStatus: f.reminderStatus,
        }))}
        calls={card.calls.map((c) => ({
          id: c.id,
          callAt: c.callAt?.toISOString() ?? '',
          done: c.done,
          dueNotice: c.dueNotice,
        }))}
        mailLogs={card.mailLogs.map((m) => ({
          id: m.id,
          channel: m.channel,
          subject: m.subject,
          toEmail: m.toEmail,
          sentAt: m.sentAt.toISOString(),
        }))}
        kindOptions={kindOptions}
        instructors={instructors.map((row) => ({
          userId: row.userId,
          label: row.label,
          phone: row.phone,
        }))}
        documentSlots={card.documentSlots.map((s) => ({
          kind: s.kind,
          mediaId: s.mediaId,
          validUntil: s.validUntil,
        }))}
        documentsEnabled={documentsEnabled}
      />
    </section>
  )
}

async function loadPersonRequiredIcons(input: {
  userId: string
  statuses: Array<{
    waitsForRequiredIcons: boolean
    formDefinitionId: string
    requiredFieldKeys: string[]
  }>
}): Promise<{ rows: RequiredIconRow[]; approved: number; total: number }> {
  const flagged = input.statuses.filter((row) => row.waitsForRequiredIcons)
  if (flagged.length === 0) {
    return { rows: [], approved: 0, total: 0 }
  }

  const definitionIds = [
    ...new Set(flagged.map((row) => row.formDefinitionId.trim()).filter(Boolean)),
  ]
  const payloadsByDefinitionId: Record<string, PersonFormAnswerPayload | null> = {}
  for (const definitionId of definitionIds) {
    try {
      const latest = await listLatestFormSubmissionForUser(input.userId, definitionId)
      payloadsByDefinitionId[definitionId] =
        (latest?.payload as PersonFormAnswerPayload | null) ?? null
    } catch {
      payloadsByDefinitionId[definitionId] = null
    }
  }

  const approvals = await listRequiredApprovalsForUser(input.userId).catch(() => [])
  const rows = buildRequiredIconRows({
    statuses: flagged,
    payloadsByDefinitionId,
    approvedFieldKeys: approvals.map((row) => row.fieldKey),
  })
  const progress = requiredIconsProgress(rows.map((row) => row.state))
  return { rows, approved: progress.approved, total: progress.total }
}

type FormAnswerSource = {
  source: 'status' | 'event_type'
  sourceLabel: string
  definitionId: string
  statusId?: string
  isMainStep?: boolean
}

/**
 * Load Forms definitions and latest submissions for the person card.
 * One Forms read per distinct definition id. Failed loads skip that block.
 * Main step and other open steps each get a status block when they have a form.
 */
async function loadPersonFormAnswerBlocks(input: {
  userId: string
  statusSteps: Array<{
    statusId: string
    formDefinitionId: string
    sourceLabel: string
    isMainStep: boolean
  }>
  eventKindsOnCard: string[]
  eventTypes: Array<{ key: string; label: string; formDefinitionId: string }>
}): Promise<PersonFormAnswerBlock[]> {
  const sources: FormAnswerSource[] = []

  for (const step of input.statusSteps) {
    if (!personFormDefinitionIdIsBound(step.formDefinitionId)) continue
    sources.push({
      source: 'status',
      sourceLabel: step.sourceLabel,
      definitionId: step.formDefinitionId.trim(),
      statusId: step.statusId,
      isMainStep: step.isMainStep,
    })
  }

  const eventTypeByKey = new Map(
    input.eventTypes.map((row) => [row.key, row] as const),
  )
  const seenKinds = new Set<string>()
  for (const kindRaw of input.eventKindsOnCard) {
    const kind = String(kindRaw ?? '').trim()
    if (!kind || seenKinds.has(kind)) continue
    seenKinds.add(kind)
    const eventType = eventTypeByKey.get(kind)
    if (!eventType || !personFormDefinitionIdIsBound(eventType.formDefinitionId)) continue
    sources.push({
      source: 'event_type',
      sourceLabel: eventType.label.trim() || kind,
      definitionId: eventType.formDefinitionId.trim(),
    })
  }

  const definitionCache = new Map<
    string,
    Awaited<ReturnType<typeof loadFormDefinition>> | null
  >()
  const submissionCache = new Map<
    string,
    Awaited<ReturnType<typeof listLatestFormSubmissionForUser>>
  >()

  async function loadDefinitionCached(definitionId: string) {
    if (definitionCache.has(definitionId)) return definitionCache.get(definitionId) ?? null
    try {
      const loaded = await loadFormDefinition(definitionId)
      // Missing / failed Forms rows come back as fallback empties — skip those.
      if (loaded.isFallback || loaded.source !== 'database') {
        definitionCache.set(definitionId, null)
        return null
      }
      definitionCache.set(definitionId, loaded)
      return loaded
    } catch {
      definitionCache.set(definitionId, null)
      return null
    }
  }

  async function loadSubmissionCached(definitionId: string) {
    if (submissionCache.has(definitionId)) {
      return submissionCache.get(definitionId) ?? null
    }
    try {
      const latest = await listLatestFormSubmissionForUser(input.userId, definitionId)
      submissionCache.set(definitionId, latest)
      return latest
    } catch {
      submissionCache.set(definitionId, null)
      return null
    }
  }

  const blocks: PersonFormAnswerBlock[] = []
  const seenBlockKeys = new Set<string>()

  for (const source of sources) {
    const blockKey = source.statusId
      ? `${source.source}:${source.statusId}:${source.definitionId}`
      : `${source.source}:${source.definitionId}`
    if (seenBlockKeys.has(blockKey)) continue

    const loaded = await loadDefinitionCached(source.definitionId)
    const latest =
      loaded != null ? await loadSubmissionCached(source.definitionId) : null

    const block = buildPersonFormAnswerBlock({
      source: source.source,
      sourceLabel: source.sourceLabel,
      definitionId: source.definitionId,
      definitionLabel: loaded?.label,
      definitionLoaded: loaded != null,
      fields: loaded?.document.fields ?? [],
      payload: latest?.payload ?? null,
      statusId: source.statusId,
      isMainStep: source.isMainStep,
    })
    if (!block) continue
    seenBlockKeys.add(blockKey)
    blocks.push(block)
  }

  return blocks
}

export type PersonStatusFormEditorModel = {
  definitionId: string
  fields: FormFieldDef[]
  initialValues: Record<string, string>
}

function payloadToStringMap(
  payload: Record<string, unknown> | null | undefined,
): Record<string, string> {
  if (!payload || typeof payload !== 'object') return {}
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(payload)) {
    if (key.endsWith('__history')) continue
    if (value == null) continue
    if (typeof value === 'string') {
      out[key] = value
      continue
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
      out[key] = String(value)
      continue
    }
    if (Array.isArray(value)) {
      out[key] = value.map((item) => String(item ?? '').trim()).filter(Boolean).join(',')
    }
  }
  return out
}

/**
 * Current-status form editor for the person card when who-may-edit allows the viewer.
 * Event-type forms stay filled/missing only.
 */
async function loadPersonStatusFormEditor(input: {
  userId: string
  status: { formDefinitionId: string; whoMayEdit: string } | null
}): Promise<PersonStatusFormEditorModel | null> {
  if (!input.status || !personFormDefinitionIdIsBound(input.status.formDefinitionId)) {
    return null
  }

  const viewer = await getAdminAccessViewer()
  const hasOnboardingEdit = await viewerMayAccessAdminResource(
    viewer,
    'admin.onboarding',
    'edit',
  ).catch(() => false)
  const mayEdit = mayEditStatusForm({
    audience: input.status.whoMayEdit,
    viewerUserId: viewer.userId,
    subjectUserId: input.userId,
    isAppAdmin: Boolean(viewer.isAppAdmin),
    hasOnboardingEdit: Boolean(hasOnboardingEdit),
  })
  if (!mayEdit) return null

  const definitionId = input.status.formDefinitionId.trim()
  try {
    const loaded = await loadFormDefinition(definitionId)
    if (loaded.isFallback || loaded.source !== 'database') return null
    const latest = await listLatestFormSubmissionForUser(input.userId, definitionId).catch(
      () => null,
    )
    return {
      definitionId,
      fields: loaded.document.fields,
      initialValues: payloadToStringMap(latest?.payload ?? null),
    }
  } catch {
    return null
  }
}
