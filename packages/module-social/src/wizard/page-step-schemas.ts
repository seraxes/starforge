/**
 * Shared Zod schemas for the page create wizard (client + server).
 */

import { z } from 'zod'

import {
  isPageContactEmail,
  isPageInstagram,
  isPageTelephone,
  isPageTiktok,
  isPageWebsite,
  isPageWhatsapp,
} from '../page-contact'
import { isPageCategoryId } from '../page-categories'

export const PAGE_WIZARD_STEP_IDS = [
  'category',
  'name',
  'contact',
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
  email: string
  telephone: string
  website: string
  whatsapp: string
  tiktok: string
  instagram: string
  avatarMediaId: string
  coverMediaId: string
  avatarFrame: { x: number; y: number; zoom: number }
  coverFrame: { x: number; y: number; zoom: number }
}

export const PAGE_WIZARD_INITIAL: PageWizardValues = {
  categoryId: '',
  name: '',
  description: '',
  email: '',
  telephone: '',
  website: '',
  whatsapp: '',
  tiktok: '',
  instagram: '',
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

/** Name is required; description stays optional and capped at 160. */
export const pageWizardNameStepSchema = pageWizardNameSchema.merge(
  pageWizardDescriptionSchema,
)

const optionalTelephone = z
  .string()
  .trim()
  .refine((value) => !value || isPageTelephone(value), {
    message: 'invalid_telephone',
  })

const optionalWebsite = z
  .string()
  .trim()
  .refine((value) => !value || isPageWebsite(value), {
    message: 'invalid_website',
  })

const optionalWhatsapp = z
  .string()
  .trim()
  .refine((value) => !value || isPageWhatsapp(value), {
    message: 'invalid_whatsapp',
  })

const optionalTiktok = z
  .string()
  .trim()
  .refine((value) => !value || isPageTiktok(value), {
    message: 'invalid_tiktok',
  })

const optionalInstagram = z
  .string()
  .trim()
  .refine((value) => !value || isPageInstagram(value), {
    message: 'invalid_instagram',
  })

/** Email is required to leave the contact step. Optional fields may be empty. */
export const pageWizardContactSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, { message: 'email_required' })
    .refine((value) => isPageContactEmail(value), { message: 'invalid_email' }),
  telephone: optionalTelephone,
  website: optionalWebsite,
  whatsapp: optionalWhatsapp,
  tiktok: optionalTiktok,
  instagram: optionalInstagram,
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
