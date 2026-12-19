/**
 * Shared Zod schemas for the group create wizard (client + server).
 */

import { z } from 'zod'

import { GROUP_VISIBILITIES, isGroupVisibility } from '../groups'

export const GROUP_WIZARD_STEP_IDS = [
  'category',
  'name',
  'cover',
  'visibility',
  'ranks',
  'review',
] as const

export type GroupWizardStepId = (typeof GROUP_WIZARD_STEP_IDS)[number]

export const GROUP_WIZARD_DESCRIPTION_MAX = 2000
export const GROUP_WIZARD_NAME_MAX = 120

export type GroupWizardRankDraft = {
  id: string
  name: string
  seedId: string | null
  canSetRank: boolean
  assignableRankIds: string[]
  canRecruit: boolean
  canRemoveMember: boolean
  canAnnounce: boolean
  canSetSticky: boolean
  canModerateGroup: boolean
  canCreateAlbums: boolean
  canManageDocuments: boolean
  canManageCalendar: boolean
}

export type GroupWizardValues = {
  categoryId: string
  name: string
  description: string
  coverMediaId: string
  visibility: string
  coverFrame: { x: number; y: number; zoom: number }
  ranks: GroupWizardRankDraft[]
}

export const GROUP_WIZARD_INITIAL: GroupWizardValues = {
  categoryId: '',
  name: '',
  description: '',
  coverMediaId: '',
  visibility: 'open',
  coverFrame: { x: 50, y: 50, zoom: 1 },
  ranks: [],
}

export const groupWizardCategorySchema = z.object({
  categoryId: z.string().trim().min(1),
})

export const groupWizardNameSchema = z.object({
  name: z.string().trim().min(1).max(GROUP_WIZARD_NAME_MAX),
})

export const groupWizardDescriptionSchema = z.object({
  description: z.string().max(GROUP_WIZARD_DESCRIPTION_MAX),
})

/** Name is required; description stays optional. */
export const groupWizardNameStepSchema = groupWizardNameSchema.merge(
  groupWizardDescriptionSchema,
)

/** Cover is optional. */
export const groupWizardCoverSchema = z.object({}).passthrough()

export const groupWizardVisibilitySchema = z.object({
  visibility: z
    .string()
    .trim()
    .refine((value) => isGroupVisibility(value), { message: 'invalid_visibility' }),
})

export const groupWizardReviewSchema = z.object({}).passthrough()

/** Rank step is done when the six defaults exist (owner may rename / retick). */
export const groupWizardRanksSchema = z.object({
  ranks: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        name: z.string().trim().min(1).max(80),
      }),
    )
    .min(1)
    .max(10),
})

export function groupWizardDraftWriteMode(
  draftId: string | null | undefined,
): 'create' | 'update' {
  return (draftId ?? '').trim() ? 'update' : 'create'
}

export function isGroupWizardStepId(value: string): value is GroupWizardStepId {
  return (GROUP_WIZARD_STEP_IDS as readonly string[]).includes(value)
}

const GROUP_WIZARD_GENERAL_STEP_IDS = [
  'category',
  'name',
  'cover',
  'visibility',
  'review',
] as const

/**
 * Step ids for a stored category. General skips ranks.
 * Team and association include the rank step.
 */
export function groupWizardStepIdsForCategory(
  kind?: string | null,
): readonly GroupWizardStepId[] {
  if (kind === 'team' || kind === 'association') return GROUP_WIZARD_STEP_IDS
  return GROUP_WIZARD_GENERAL_STEP_IDS
}

export { GROUP_VISIBILITIES }
