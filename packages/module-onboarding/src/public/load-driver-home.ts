/**
 * Signed-in driver home for the account page and the driver-home particle.
 */

import 'server-only'

import { getAccessViewer, viewerMayAccessAdminResource } from '@/core/acl/access'
import type { FormFieldDef } from '@/modules/forms/api'
import {
  listLatestFormSubmissionForUser,
  loadFormDefinition,
} from '@/modules/forms/api.server'

import type { DriverHomeCompanyContractView } from '../company-contract-driver-home'
import { loadDriverHomeCompanyContract } from '../company-contract-driver-home-store'
import { filterDashboardTilesForViewer } from '../dashboard-tile-rules'
import { listDashboardTiles } from '../dashboard-tile-store'
import type { PersonFormAnswerPayload } from '../person-form-answers'
import {
  buildRequiredIconRows,
  requiredIconsProgress,
  type RequiredIconRow,
} from '../required-icons'
import { mayEditStatusForm } from '../status-form-edit-rules'
import {
  getIdentityFacts,
  getStatusById,
  listRequiredApprovalsForUser,
  listStatuses,
} from '../store'
import type { DriverHomeTile } from './driver-home-view'

export type DriverHomeStatusForm = {
  definitionId: string
  fields: FormFieldDef[]
  initialValues: Record<string, string>
}

export type DriverHomeModel = {
  label: string
  /** Current status step colour (empty allowed). */
  stepColor: string
  actionChip: string
  nextStep: string
  tiles: DriverHomeTile[]
  /** Present only when the status has a form and the viewer may edit it. */
  statusForm: DriverHomeStatusForm | null
  /** Required icons from statuses flagged waitsForRequiredIcons. Empty when none. */
  requiredIcons: RequiredIconRow[]
  requiredIconsApproved: number
  requiredIconsTotal: number
  /** Sent / signed company contract from the Documents door. Null leaves the home unchanged. */
  companyContract: DriverHomeCompanyContractView | null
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

/** Null when the person has no current status. */
export async function loadDriverHomeForUser(userId: string): Promise<DriverHomeModel | null> {
  const id = userId.trim()
  if (!id) return null

  const facts = await getIdentityFacts(id).catch(() => null)
  const statusId = facts?.statusId?.trim() ?? ''
  if (!statusId) return null

  const status = await getStatusById(statusId).catch(() => null)
  if (!status) return null

  const viewer = await getAccessViewer()
  const isStaff =
    Boolean(viewer.isAppAdmin) ||
    (await viewerMayAccessAdminResource(viewer, 'admin.onboarding', 'edit').catch(() => false))

  const tiles = await listDashboardTiles().catch(() => [])
  const visible = filterDashboardTilesForViewer(tiles, statusId, isStaff)

  let statusForm: DriverHomeStatusForm | null = null
  const definitionId = status.formDefinitionId.trim()
  if (definitionId) {
    const mayEdit = mayEditStatusForm({
      audience: status.whoMayEdit,
      viewerUserId: viewer.userId,
      subjectUserId: id,
      isAppAdmin: Boolean(viewer.isAppAdmin),
      hasOnboardingEdit: isStaff,
    })
    if (mayEdit) {
      try {
        const loaded = await loadFormDefinition(definitionId)
        if (!(loaded.isFallback && loaded.source !== 'database')) {
          const latest = await listLatestFormSubmissionForUser(id, definitionId).catch(
            () => null,
          )
          statusForm = {
            definitionId,
            fields: loaded.document.fields,
            initialValues: payloadToStringMap(latest?.payload ?? null),
          }
        }
      } catch {
        statusForm = null
      }
    }
  }

  const allStatuses = await listStatuses().catch(() => [])
  const flagged = allStatuses.filter((row) => row.waitsForRequiredIcons)
  const definitionIds = [
    ...new Set(
      flagged
        .map((row) => row.formDefinitionId.trim())
        .filter(Boolean),
    ),
  ]
  const payloadsByDefinitionId: Record<string, PersonFormAnswerPayload | null> = {}
  for (const defId of definitionIds) {
    try {
      const latest = await listLatestFormSubmissionForUser(id, defId)
      payloadsByDefinitionId[defId] =
        (latest?.payload as PersonFormAnswerPayload | null) ?? null
    } catch {
      payloadsByDefinitionId[defId] = null
    }
  }
  const approvals = await listRequiredApprovalsForUser(id).catch(() => [])
  const requiredIcons = buildRequiredIconRows({
    statuses: flagged.map((row) => ({
      waitsForRequiredIcons: row.waitsForRequiredIcons,
      formDefinitionId: row.formDefinitionId,
      requiredFieldKeys: row.requiredFieldKeys,
    })),
    payloadsByDefinitionId,
    approvedFieldKeys: approvals.map((row) => row.fieldKey),
  })
  const progress = requiredIconsProgress(requiredIcons.map((row) => row.state))
  const companyContract = await loadDriverHomeCompanyContract(id).catch(() => null)

  return {
    label: status.displayLabel.trim() || status.name.trim(),
    stepColor: status.stepColor.trim(),
    actionChip: status.actionChip.trim(),
    nextStep: status.nextStepMessage.trim(),
    tiles: visible.map((tile) => ({
      id: tile.id,
      title: tile.title,
      icon: tile.icon,
      url: tile.url,
    })),
    statusForm,
    requiredIcons,
    requiredIconsApproved: progress.approved,
    requiredIconsTotal: progress.total,
    companyContract,
  }
}
