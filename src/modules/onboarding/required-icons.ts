/**
 * Pure required-icon rules for Onboarding slice 17.
 * Forms owns the answer. Onboarding stores field keys, step colour, wait flag, and an approval mark (no copied value).
 * Unit tests hit this module without a database.
 */

import {
  isPersonFormFieldMissing,
  type PersonFormAnswerPayload,
} from './person-form-answers'

/** Empty = missing value. Submitted = present value, no mark. Approved = present value + mark. */
export const REQUIRED_ICON_STATES = ['empty', 'submitted', 'approved'] as const

export type RequiredIconState = (typeof REQUIRED_ICON_STATES)[number]

export type RequiredIconRow = {
  fieldKey: string
  /** Forms definition that supplies the value for this key. */
  formDefinitionId: string
  state: RequiredIconState
}

export type FlaggedStatusForIcons = {
  waitsForRequiredIcons: boolean
  formDefinitionId: string
  requiredFieldKeys: ReadonlyArray<string>
}

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

/**
 * Parse required field keys from a form control (newline / comma list) or a stored array.
 * Empty tokens dropped. Order kept; duplicates removed (first wins).
 */
export function normalizeRequiredFieldKeys(raw: unknown): string[] {
  let parts: string[] = []
  if (Array.isArray(raw)) {
    parts = raw.map((item) => asTrimmed(item))
  } else if (typeof raw === 'string') {
    parts = raw.split(/[\n,]/).map((part) => part.trim())
  } else if (raw == null) {
    parts = []
  } else {
    parts = [asTrimmed(raw)]
  }

  const out: string[] = []
  const seen = new Set<string>()
  for (const key of parts) {
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(key)
  }
  return out
}

/** Step colour — same kind of string as a staff tag colour. Empty is allowed. */
export function normalizeStepColor(raw: unknown): string {
  return asTrimmed(raw)
}

export function asBoolFlag(raw: unknown, fallback = false): boolean {
  if (raw === undefined || raw === null || raw === '') return fallback
  if (typeof raw === 'boolean') return raw
  const s = String(raw).trim().toLowerCase()
  if (s === '1' || s === 'true' || s === 'on' || s === 'yes') return true
  if (s === '0' || s === 'false' || s === 'off' || s === 'no') return false
  return Boolean(raw)
}

/**
 * Icon state for one required field.
 * A mark never turns an empty value into approved.
 */
export function resolveRequiredIconState(input: {
  value: PersonFormAnswerPayload[string]
  hasApprovalMark: boolean
}): RequiredIconState {
  if (isPersonFormFieldMissing(input.value)) return 'empty'
  if (input.hasApprovalMark) return 'approved'
  return 'submitted'
}

/**
 * Approve only when the Forms value is present.
 * Approving an empty value must write nothing.
 */
export function mayApproveRequiredIcon(
  value: PersonFormAnswerPayload[string],
): boolean {
  return !isPersonFormFieldMissing(value)
}

/** Progress: how many listed keys are approved, out of how many are listed. */
export function requiredIconsProgress(
  states: ReadonlyArray<RequiredIconState>,
): { approved: number; total: number } {
  const total = states.length
  let approved = 0
  for (const state of states) {
    if (state === 'approved') approved += 1
  }
  return { approved, total }
}

/**
 * Collect unique field keys from statuses flagged waitsForRequiredIcons.
 * Same field key shows once (first flagged status wins the form definition).
 * No flagged status → empty list (no icon row).
 */
export function collectRequiredIconSources(
  statuses: ReadonlyArray<FlaggedStatusForIcons>,
): Array<{ fieldKey: string; formDefinitionId: string }> {
  const out: Array<{ fieldKey: string; formDefinitionId: string }> = []
  const seen = new Set<string>()
  for (const status of statuses) {
    if (!status.waitsForRequiredIcons) continue
    const definitionId = asTrimmed(status.formDefinitionId)
    for (const key of normalizeRequiredFieldKeys(status.requiredFieldKeys)) {
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ fieldKey: key, formDefinitionId: definitionId })
    }
  }
  return out
}

/**
 * Build icon rows for the driver home / person card.
 * Values come from the latest Forms submission of each source definition.
 */
export function buildRequiredIconRows(input: {
  statuses: ReadonlyArray<FlaggedStatusForIcons>
  payloadsByDefinitionId: Readonly<
    Record<string, PersonFormAnswerPayload | null | undefined>
  >
  approvedFieldKeys: ReadonlyArray<string> | ReadonlySet<string>
}): RequiredIconRow[] {
  const approved =
    input.approvedFieldKeys instanceof Set
      ? input.approvedFieldKeys
      : new Set(
          [...input.approvedFieldKeys].map((key) => asTrimmed(key)).filter(Boolean),
        )

  return collectRequiredIconSources(input.statuses).map(({ fieldKey, formDefinitionId }) => {
    const payload = definitionIdPayload(input.payloadsByDefinitionId, formDefinitionId)
    const raw =
      payload && Object.prototype.hasOwnProperty.call(payload, fieldKey)
        ? payload[fieldKey]
        : undefined
    return {
      fieldKey,
      formDefinitionId,
      state: resolveRequiredIconState({
        value: raw,
        hasApprovalMark: approved.has(fieldKey),
      }),
    }
  })
}

function definitionIdPayload(
  map: Readonly<Record<string, PersonFormAnswerPayload | null | undefined>>,
  definitionId: string,
): PersonFormAnswerPayload | null {
  const id = asTrimmed(definitionId)
  if (!id) return null
  const payload = map[id]
  return payload && typeof payload === 'object' ? payload : null
}

/**
 * Icon states for one target status’s listed keys (move gate).
 * Uses that status’s form definition only.
 */
export function iconStatesForStatusKeys(input: {
  requiredFieldKeys: ReadonlyArray<string>
  formDefinitionId: string
  payload: PersonFormAnswerPayload | null | undefined
  approvedFieldKeys: ReadonlyArray<string> | ReadonlySet<string>
}): RequiredIconState[] {
  const approved =
    input.approvedFieldKeys instanceof Set
      ? input.approvedFieldKeys
      : new Set(
          [...input.approvedFieldKeys].map((key) => asTrimmed(key)).filter(Boolean),
        )
  const payload =
    input.payload && typeof input.payload === 'object' ? input.payload : null
  const keys = normalizeRequiredFieldKeys(input.requiredFieldKeys)
  return keys.map((fieldKey) => {
    const raw =
      payload && Object.prototype.hasOwnProperty.call(payload, fieldKey)
        ? payload[fieldKey]
        : undefined
    return resolveRequiredIconState({
      value: raw,
      hasApprovalMark: approved.has(fieldKey),
    })
  })
}

/**
 * A status flagged waitsForRequiredIcons cannot become the main step until
 * every listed key is approved. Unflagged targets move as today.
 */
export function mayEnterStatusWaitingForIcons(input: {
  waitsForRequiredIcons: boolean
  iconStates: ReadonlyArray<RequiredIconState>
}): boolean {
  if (!input.waitsForRequiredIcons) return true
  if (input.iconStates.length === 0) return true
  return input.iconStates.every((state) => state === 'approved')
}

/** Error when a move onto a waiting status is refused. */
export function requiredIconsMoveBlockedError(): string {
  return 'Required icons must all be approved before moving to this status.'
}
