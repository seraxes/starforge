/**
 * Pure helpers for showing Forms answers on the Onboarding person card.
 * The server page builds blocks; unit tests hit this module without a database.
 * Answers stay in Forms — Onboarding never copies the payload onto sf_onboarding_*.
 */

/** Minimal field shape from a Forms definition document. */
export type PersonFormAnswerFieldDef = {
  name: string
  label?: string
  type: string
}

/** One definition field as filled or missing for the person card. */
export type PersonFormFieldAnswer = {
  name: string
  label: string
  type: string
  state: 'filled' | 'missing'
  /**
   * Display string when filled. File fields show the Media id.
   * Empty when missing.
   */
  value: string
}

/** One form block on the person card (status or event-type definition). */
export type PersonFormAnswerBlock = {
  /** Stable React key. */
  key: string
  source: 'status' | 'event_type'
  /** Status display name or event-type label. */
  sourceLabel: string
  definitionId: string
  definitionLabel: string
  fields: PersonFormFieldAnswer[]
  /** Status id when source is status (main or open step). */
  statusId?: string
  /** True only for the person’s current main-step form. Editor attaches here only. */
  isMainStep?: boolean
}

export type PersonFormAnswerPayload = Record<
  string,
  string | string[] | number | boolean | null | undefined
>

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

/** True when the status / event type stores a Forms definition id. */
export function personFormDefinitionIdIsBound(definitionId: unknown): boolean {
  return asTrimmed(definitionId) !== ''
}

/** File-history payload keys (`${name}__history`) are not card fields. */
export function isPersonFormHistoryFieldName(name: unknown): boolean {
  return asTrimmed(name).endsWith('__history')
}

/**
 * Empty payload, missing key, null, or blank string → missing.
 * Any other present value → filled (including 0 / false / non-empty arrays).
 */
export function isPersonFormFieldMissing(
  value: PersonFormAnswerPayload[string],
): boolean {
  if (value === undefined || value === null) return true
  if (typeof value === 'string') return value.trim() === ''
  if (Array.isArray(value)) {
    return value.length === 0 || value.every((item) => asTrimmed(item) === '')
  }
  return false
}

/** Format a present payload value for the card. File fields show the Media id. */
export function formatPersonFormFieldValue(
  type: string,
  value: PersonFormAnswerPayload[string],
): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) {
    return value.map((item) => asTrimmed(item)).filter(Boolean).join(', ')
  }
  // File Media id is a string; keep a safe fallback for odd shapes.
  if (asTrimmed(type) === 'file') return asTrimmed(value)
  return asTrimmed(value)
}

/**
 * Build filled/missing rows from definition fields and the latest payload.
 * Skips `${name}__history`. Empty / null payload → every field missing.
 */
export function buildPersonFormFieldAnswers(
  fields: ReadonlyArray<PersonFormAnswerFieldDef>,
  payload: PersonFormAnswerPayload | null | undefined,
): PersonFormFieldAnswer[] {
  const data = payload && typeof payload === 'object' ? payload : {}
  const rows: PersonFormFieldAnswer[] = []

  for (const field of fields) {
    const name = asTrimmed(field.name)
    if (!name || isPersonFormHistoryFieldName(name)) continue

    const type = asTrimmed(field.type) || 'text'
    const label = asTrimmed(field.label) || name
    const raw = Object.prototype.hasOwnProperty.call(data, name)
      ? data[name]
      : undefined
    const missing = isPersonFormFieldMissing(raw)

    rows.push({
      name,
      label,
      type,
      state: missing ? 'missing' : 'filled',
      value: missing ? '' : formatPersonFormFieldValue(type, raw),
    })
  }

  return rows
}

export type BuildPersonFormAnswerBlockInput = {
  source: 'status' | 'event_type'
  sourceLabel: string
  definitionId: unknown
  /** Forms definition label when the load succeeded. */
  definitionLabel?: string
  /** False when Forms failed to load the definition — skip the block. */
  definitionLoaded: boolean
  fields: ReadonlyArray<PersonFormAnswerFieldDef>
  payload?: PersonFormAnswerPayload | null
  /** Status id when this block is a status / open-step form. */
  statusId?: unknown
  /** True only for the current main step. */
  isMainStep?: boolean
}

/**
 * Build one person-card form block.
 * Empty definition id → null (no block).
 * Failed Forms load → null (rest of the card still renders).
 */
export function buildPersonFormAnswerBlock(
  input: BuildPersonFormAnswerBlockInput,
): PersonFormAnswerBlock | null {
  const definitionId = asTrimmed(input.definitionId)
  if (!personFormDefinitionIdIsBound(definitionId)) return null
  if (!input.definitionLoaded) return null

  const sourceLabel = asTrimmed(input.sourceLabel) || definitionId
  const definitionLabel = asTrimmed(input.definitionLabel) || definitionId
  const statusId = asTrimmed(input.statusId)
  const keyBase = statusId
    ? `${input.source}:${statusId}:${definitionId}`
    : `${input.source}:${sourceLabel}:${definitionId}`

  return {
    key: keyBase,
    source: input.source,
    sourceLabel,
    definitionId,
    definitionLabel,
    fields: buildPersonFormFieldAnswers(input.fields, input.payload),
    ...(statusId ? { statusId } : {}),
    ...(input.isMainStep ? { isMainStep: true } : {}),
  }
}
