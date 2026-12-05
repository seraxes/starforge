/**
 * Production wiring for applyOnboardingPerson.
 * Loads the recruiting Forms definition, stores the submission through the
 * Forms public door, projects mapped facts, and signs the person in.
 */

import 'server-only'

import { headers } from 'next/headers'

import { auth } from '@/core/auth'
import type { FormFieldDef, FormSubmissionPayload } from '@/modules/forms/api'
import { createFormSubmissionForUser, loadFormDefinition } from '@/modules/forms/api.server'

import {
  applyOnboardingPerson,
  type ApplyDeps,
  type ApplyFieldKeys,
  type ApplyResult,
} from './apply'
import type { OnboardingDoorResult } from './door'
import { buildInviteDeps } from './invite-runtime'
import { loadOnboardingModuleSettings } from './settings'
import {
  ensureSeededStatuses,
  getStatusByKey,
  writeIdentityFacts,
} from './store'

async function getRecruitingFormDefinitionId(): Promise<string> {
  await ensureSeededStatuses()
  const recruiting = await getStatusByKey('recruiting')
  return recruiting?.formDefinitionId?.trim() ?? ''
}

async function loadFormFields(definitionId: string): Promise<FormFieldDef[] | null> {
  const id = definitionId.trim()
  if (!id) return null
  const loaded = await loadFormDefinition(id)
  if (loaded.isFallback && loaded.source !== 'database') return null
  return loaded.document.fields
}

async function storeSubmission(input: {
  userId: string
  definitionId: string
  payload: FormSubmissionPayload
}): Promise<void> {
  const created = await createFormSubmissionForUser(
    input.userId,
    input.definitionId,
    input.payload,
  )
  if (!created) {
    throw new Error('Could not store the application form submission.')
  }
}

async function projectFacts(
  userId: string,
  input: { driverCode?: string | null; stationId?: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const result = await writeIdentityFacts(userId, {
    ...(input.driverCode !== undefined ? { driverCode: input.driverCode ?? '' } : {}),
    ...(input.stationId !== undefined ? { stationId: input.stationId } : {}),
  })
  if (!result.ok) return result
  return { ok: true }
}

async function signInWithPassword(email: string, password: string): Promise<void> {
  await auth.api.signInEmail({
    body: { email, password },
    headers: await headers(),
  })
}

function fieldKeysFromSettings(settings: ApplyFieldKeys): ApplyFieldKeys {
  return {
    emailFieldKey: settings.emailFieldKey.trim(),
    nameFieldKey: settings.nameFieldKey.trim(),
    phoneFieldKey: settings.phoneFieldKey.trim(),
    driverCodeFieldKey: settings.driverCodeFieldKey.trim(),
    stationFieldKey: settings.stationFieldKey.trim(),
  }
}

export async function buildApplyDeps(opts: {
  isEnabled: boolean | (() => boolean | Promise<boolean>)
}): Promise<ApplyDeps> {
  const inviteDeps = await buildInviteDeps(opts)
  const loaded = await loadOnboardingModuleSettings()
  return {
    ...inviteDeps,
    getRecruitingFormDefinitionId,
    loadFormFields,
    fieldKeys: fieldKeysFromSettings(loaded.settings),
    storeSubmission,
    projectFacts,
    signIn: signInWithPassword,
  }
}

export async function applyPersonWithRuntime(
  rawValues: Record<string, string>,
  opts: {
    isEnabled: boolean | (() => boolean | Promise<boolean>)
  },
): Promise<OnboardingDoorResult<ApplyResult>> {
  const deps = await buildApplyDeps(opts)
  return applyOnboardingPerson(rawValues, deps)
}
