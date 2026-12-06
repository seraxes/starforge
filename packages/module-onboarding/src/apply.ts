/**
 * Public apply orchestration — recruiting Forms definition → Core user →
 * Forms submission → identity facts → sign-in.
 * Injectable deps keep unit tests free of DB / Better Auth / Forms store.
 * Never returns the one-time password to the caller result.
 */

import { randomBytes } from 'node:crypto'

import type { FormFieldDef, FormSubmissionPayload } from '@/modules/forms/api'
import { evaluateAndValidateFields } from '@/modules/forms/api'

import { runOnboardingDoor, type OnboardingDoorResult } from './door'
import {
  inviteOnboardingPerson,
  type InviteDeps,
  type InviteResult,
} from './invite'
import { validateDriverCode } from './status-rules'

export type ApplyFieldKeys = {
  emailFieldKey: string
  nameFieldKey: string
  phoneFieldKey: string
  driverCodeFieldKey: string
  stationFieldKey: string
}

export type ApplyDeps = InviteDeps & {
  getRecruitingFormDefinitionId: () => Promise<string>
  loadFormFields: (definitionId: string) => Promise<FormFieldDef[] | null>
  fieldKeys: ApplyFieldKeys
  storeSubmission: (input: {
    userId: string
    definitionId: string
    payload: FormSubmissionPayload
  }) => Promise<void>
  projectFacts: (
    userId: string,
    input: { driverCode?: string | null; stationId?: string },
  ) => Promise<{ ok: true } | { ok: false; error: string }>
  signIn: (email: string, password: string) => Promise<void>
  /** Override evaluate (tests). Defaults to Forms public-door helper. */
  evaluateFields?: (
    fields: FormFieldDef[],
    rawValues: Record<string, string>,
  ) => { values: Record<string, string>; error?: string }
}

export type ApplyResult =
  | {
      ok: true
      userId: string
      email: string
      name: string
      statusId: string
      definitionId: string
    }
  | { ok: false; error: string }

function defaultPassword(): string {
  return `Tmp!${randomBytes(24).toString('base64url')}`
}

function resolveFieldKey(configured: string, fallback: string): string {
  const key = configured.trim()
  return key || fallback
}

function readMappedValue(
  payload: Record<string, string>,
  configuredKey: string,
  fallbackName: string,
): string {
  const key = resolveFieldKey(configuredKey, fallbackName)
  return String(payload[key] ?? '').trim()
}

/**
 * Apply through the recruiting status Forms definition.
 * Off → `{ ok: false, reason: 'disabled' }` and never creates a user.
 */
export async function applyOnboardingPerson(
  rawValues: Record<string, string>,
  deps: ApplyDeps,
): Promise<OnboardingDoorResult<ApplyResult>> {
  return runOnboardingDoor(deps.isEnabled, async () => {
    const definitionId = (await deps.getRecruitingFormDefinitionId()).trim()
    if (!definitionId) {
      return { ok: false, error: 'Recruiting form is not configured.' }
    }

    const fields = await deps.loadFormFields(definitionId)
    if (!fields || fields.length === 0) {
      return { ok: false, error: 'Recruiting form definition was not found.' }
    }

    const evaluate = deps.evaluateFields ?? evaluateAndValidateFields
    const evaluated = evaluate(fields, rawValues)
    if (evaluated.error) {
      return { ok: false, error: evaluated.error }
    }

    const payload = evaluated.values
    const keys = deps.fieldKeys
    const email = readMappedValue(payload, keys.emailFieldKey, 'email').toLowerCase()
    const name = readMappedValue(payload, keys.nameFieldKey, 'name')
    if (!email || !email.includes('@')) {
      return { ok: false, error: 'A valid email is required.' }
    }
    if (!name) {
      return { ok: false, error: 'Name is required.' }
    }

    const phoneKey = keys.phoneFieldKey.trim()
    const phone = phoneKey ? String(payload[phoneKey] ?? '').trim() : ''

    const driverKey = keys.driverCodeFieldKey.trim()
    let driverCode: string | null | undefined
    if (driverKey) {
      const rawCode = String(payload[driverKey] ?? '').trim()
      if (rawCode) {
        const checked = validateDriverCode(rawCode)
        if (!checked.ok) return checked
        driverCode = checked.value
      }
    }

    const stationKey = keys.stationFieldKey.trim()
    const stationId = stationKey ? String(payload[stationKey] ?? '').trim() : ''

    const password = deps.generatePassword?.() ?? defaultPassword()
    const inviteDeps: InviteDeps = {
      ...deps,
      generatePassword: () => password,
    }

    const invited = await inviteOnboardingPerson(
      { name, email, phone },
      inviteDeps,
    )
    if (!invited.ok) {
      return { ok: false, error: 'Onboarding is disabled.' }
    }
    if (!invited.value.ok) {
      return invited.value
    }

    const invite: Extract<InviteResult, { ok: true }> = invited.value

    await deps.storeSubmission({
      userId: invite.userId,
      definitionId,
      payload,
    })

    if (driverCode !== undefined || stationId) {
      const projected = await deps.projectFacts(invite.userId, {
        ...(driverCode !== undefined ? { driverCode } : {}),
        ...(stationId ? { stationId } : {}),
      })
      if (!projected.ok) {
        return { ok: false, error: projected.error }
      }
    }

    try {
      await deps.signIn(email, password)
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : 'Account created, but automatic sign-in failed.',
      }
    }

    return {
      ok: true,
      userId: invite.userId,
      email: invite.email,
      name: invite.name,
      statusId: invite.statusId,
      definitionId,
    }
  })
}
