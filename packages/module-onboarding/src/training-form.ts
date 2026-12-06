/**
 * Ensure the shared Forms definition for training points (idempotent).
 * Inserts when the id is missing; does not update an existing row.
 */

import 'server-only'

import {
  DEFAULT_ONBOARDING_TRAINING_POINTS_FORM_ID,
  emptyFormDefinitionDocument,
} from '@/modules/forms/api'
import { ensureFormDefinitionSeed } from '@/modules/forms/api.server'

export { DEFAULT_ONBOARDING_TRAINING_POINTS_FORM_ID }

export async function ensureOnboardingTrainingPointsFormSeeded(): Promise<string> {
  const document = emptyFormDefinitionDocument('onboarding-training-points')
  const seeded = await ensureFormDefinitionSeed({
    id: DEFAULT_ONBOARDING_TRAINING_POINTS_FORM_ID,
    document,
    label: document.title || 'Training points',
  })
  return seeded.id
}
