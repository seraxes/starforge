/**
 * Forms module public door (client-safe).
 *
 * Events, Profiles, Payments, and Onboarding import pure helpers from here:
 *
 *   import { registerFormPreset, evaluateAndValidateFields } from '@/modules/forms/api'
 *
 * Evaluate, presets, `registerFormPreset`, and client helpers live here.
 * This file stays free of `server-only` so `'use client'` surfaces and unit
 * tests can import it. Definition load/save and submission writes live on
 * `@/modules/forms/api.server`.
 *
 * The Form particle binds the server action from `./actions` for
 * `useActionState`. Forms admin imports engine leaves. Field schema stays
 * form data. Do not invent a second builder — seed fields plus `onSubmitted`.
 */

export {
  addFormPresetListener,
  clearFormPresetRegistrations,
  getRegisteredFormPreset,
  listRegisteredFormPresets,
  registerFormPreset,
  runFormPresetOnSubmitted,
} from './preset-registry'
export type {
  FormPresetMessages,
  FormPresetOnSubmitted,
  FormPresetOnSubmittedResult,
  FormPresetRegistration,
  FormSubmittedContext,
} from './preset-registry'

export {
  DEFAULT_ADS_ADVERTISER_FORM_ID,
  DEFAULT_CONTACT_FORM_ID,
  DEFAULT_EVENT_REGISTRATION_FORM_ID,
  DEFAULT_ONBOARDING_TRAINING_POINTS_FORM_ID,
  DEFAULT_PROFILE_FORM_ID,
  DEFAULT_SUBSCRIPTION_REGISTRATION_FORM_ID,
  FORM_PRESETS,
  defaultMessagesForPreset,
  fieldsForPreset,
  getFormPresetMeta,
  isFormPresetId,
  isProtectedFormDefinitionId,
  listFormPresetMetas,
  listFormPresetsByCategory,
  presetSeedFields,
} from './presets'

export {
  emptyFormDefinitionDocument,
  formFieldChoices,
  formHasCaptchaField,
  serializeFormDefinitionDocument,
} from './definition'

export { createRowDraft, ensureFormSectionsEmptyRows } from './rows'

export { computeLiveValues, evaluateAndValidateFields } from './evaluate'
export {
  describeDateTimeConstraints,
  htmlInputTypeForField,
  isDateTimeFieldType,
} from './date-constraints'
export { fieldsToJsonSchema } from './schema-json'

export type {
  FormDefinitionDocument,
  FormDefinitionLoadResult,
  FormFieldDef,
  FormFieldOption,
  FormPresetId,
  FormSectionDef,
  FormSubmissionPayload,
  FormSubmitActionState,
} from './types'

export type { FormSubmissionForUser } from './submission-lookup'
