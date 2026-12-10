/**
 * Shared Zod schemas for the page create wizard (client + server).
 */

import { z } from 'zod'

import { isPageCategoryId } from '../page-categories'

export const PAGE_WIZARD_STEP_IDS = [
  'category',
  'name',
  'description',
  'photos',
  'review',
] as const

export type PageWizardStepId = (typeof PAGE_WIZARD_STEP_IDS)[number]

export const PAGE_WIZARD_DESCRIPTION_MAX = 160
export const PAGE_WIZARD_NAME_MAX = 120

export type PageWizardValues = {
  categoryId: string
  name: string
  description: string
  avatarMediaId: string
  coverMediaId: string
  avatarFrame: { x: number; y: number; zoom: number }
  coverFrame: { x: number; y: number; zoom: number }
}

export const PAGE_WIZARD_INITIAL: PageWizardValues = {
  categoryId: '',
  name: '',
  description: '',
  avatarMediaId: '',
  coverMediaId: '',
  avatarFrame: { x: 50, y: 50, zoom: 1 },
  coverFrame: { x: 50, y: 50, zoom: 1 },
}

export const pageWizardCategorySchema = z.object({
  categoryId: z
    .string()
    .trim()
    .min(1)
    .refine((value) => isPageCategoryId(value), { message: 'unknown_category' }),
})

export const pageWizardNameSchema = z.object({
  name: z.string().trim().min(1).max(PAGE_WIZARD_NAME_MAX),
})

export const pageWizardDescriptionSchema = z.object({
  description: z.string().max(PAGE_WIZARD_DESCRIPTION_MAX),
})

/** Photos are optional — a failed / skipped upload must not block publish. */
export const pageWizardPhotosSchema = z.object({}).passthrough()

export const pageWizardReviewSchema = z.object({}).passthrough()

/** Whether name `onLeave` should create or update. */
export function pageWizardDraftWriteMode(
  draftId: string | null | undefined,
): 'create' | 'update' {
  return (draftId ?? '').trim() ? 'update' : 'create'
}

export function isPageWizardStepId(value: string): value is PageWizardStepId {
  return (PAGE_WIZARD_STEP_IDS as readonly string[]).includes(value)
}
