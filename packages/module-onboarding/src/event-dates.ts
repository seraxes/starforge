/**
 * Pure helpers for staff-set event requested dates on the Forms submission.
 * Forms owns the payload. The event row keeps confirmed day, outcome, trainer, and depot.
 * Unit tests hit this module without a database.
 */

export type EventDatePayload = Record<string, string>

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function asNonEmptyNames(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const names: string[] = []
  for (const item of raw) {
    const name = asTrimmed(item)
    if (name) names.push(name)
  }
  return names
}

function asDateList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => asTrimmed(item)).filter(Boolean)
  }
  if (typeof raw === 'string') {
    return raw
      .split(/[\n,]/)
      .map((part) => part.trim())
      .filter(Boolean)
  }
  return []
}

function isBlankPayloadValue(value: unknown): boolean {
  if (value === undefined || value === null) return true
  if (typeof value === 'string') return value.trim() === ''
  if (Array.isArray(value)) {
    return value.length === 0 || value.every((item) => asTrimmed(item) === '')
  }
  return false
}

/**
 * Map staff requested dates onto the event type’s dateFieldNames in order.
 * One date per key. Extra dates beyond the key list are refused.
 * Blank dates are omitted (never send a blank date key into a Forms update).
 * Empty form definition id or empty date field names refuse the write.
 */
export function mapRequestedDatesToSubmissionPayload(input: {
  formDefinitionId: unknown
  dateFieldNames: unknown
  requestedDates: unknown
}):
  | { ok: true; definitionId: string; dateFieldNames: string[]; payload: EventDatePayload }
  | { ok: false; error: string } {
  const definitionId = asTrimmed(input.formDefinitionId)
  const dateFieldNames = asNonEmptyNames(input.dateFieldNames)
  if (!definitionId) {
    return {
      ok: false,
      error: 'This event type has no Forms definition for requested dates.',
    }
  }
  if (dateFieldNames.length === 0) {
    return {
      ok: false,
      error: 'This event type has no date field names for requested dates.',
    }
  }

  const dates = asDateList(input.requestedDates)
  if (dates.length > dateFieldNames.length) {
    return {
      ok: false,
      error: `At most ${dateFieldNames.length} requested date(s) are allowed for this event type.`,
    }
  }

  const payload: EventDatePayload = {}
  for (let i = 0; i < dates.length; i += 1) {
    const key = dateFieldNames[i]!
    const value = dates[i]!
    if (value) payload[key] = value
  }

  return { ok: true, definitionId, dateFieldNames, payload }
}

/**
 * Keep staff-set date fields when an empty resubmit omits or blanks them.
 * Before the Forms door call: for each date field name, if the incoming value
 * is missing or blank, keep the current non-blank value. Non-blank incoming
 * overwrites. Blank keys are not included in the result (so an in-place update
 * does not clear them via Forms merge). Other payload keys pass through as given.
 *
 * Does not change Forms file-history merge — date fields only.
 */
export function keepStaffSetDateFields(input: {
  dateFieldNames: unknown
  current: Record<string, unknown> | null | undefined
  incoming: Record<string, unknown>
}): EventDatePayload {
  const dateFieldNames = asNonEmptyNames(input.dateFieldNames)
  const dateKeys = new Set(dateFieldNames)
  const current =
    input.current && typeof input.current === 'object' ? input.current : {}
  const incoming =
    input.incoming && typeof input.incoming === 'object' ? input.incoming : {}

  const out: EventDatePayload = {}

  for (const [key, value] of Object.entries(incoming)) {
    if (dateKeys.has(key)) continue
    if (value === undefined || value === null) continue
    out[key] = typeof value === 'string' ? value : String(value)
  }

  for (const name of dateFieldNames) {
    const incomingRaw = Object.prototype.hasOwnProperty.call(incoming, name)
      ? incoming[name]
      : undefined
    const incomingBlank = isBlankPayloadValue(incomingRaw)
    if (!incomingBlank) {
      out[name] = asTrimmed(incomingRaw)
      continue
    }

    const currentRaw = Object.prototype.hasOwnProperty.call(current, name)
      ? current[name]
      : undefined
    if (!isBlankPayloadValue(currentRaw)) {
      out[name] = asTrimmed(currentRaw)
    }
  }

  return out
}

export type StaffRequestedDatesWritePlan =
  | { ok: true; skip: true }
  | {
      ok: true
      skip: false
      definitionId: string
      dateFieldNames: string[]
      /** Payload to send to create/update — blanks already dropped; staff dates kept. */
      payload: EventDatePayload
    }
  | { ok: false; error: string }

/**
 * Plan a Forms write for staff-set requested dates on an event save.
 * No form definition / no date field names → refuse when dates are present;
 * otherwise skip (event-only save). Extra dates beyond the key list refuse.
 * Empty requested dates → skip (do not create an empty submission).
 * When writing, empty slots among the mapped keys keep the current staff value
 * via keepStaffSetDateFields before the Forms door call.
 */
export function planStaffRequestedDatesWrite(input: {
  formDefinitionId: unknown
  dateFieldNames: unknown
  requestedDates: unknown
  /** Latest submission payload for this user + definition, if any. */
  currentPayload?: Record<string, unknown> | null
}): StaffRequestedDatesWritePlan {
  const definitionId = asTrimmed(input.formDefinitionId)
  const dateFieldNames = asNonEmptyNames(input.dateFieldNames)
  const dates = asDateList(input.requestedDates)

  if (!definitionId || dateFieldNames.length === 0) {
    if (dates.length > 0) {
      return {
        ok: false,
        error: !definitionId
          ? 'This event type has no Forms definition for requested dates.'
          : 'This event type has no date field names for requested dates.',
      }
    }
    return { ok: true, skip: true }
  }

  if (dates.length === 0) {
    return { ok: true, skip: true }
  }

  const mapped = mapRequestedDatesToSubmissionPayload({
    formDefinitionId: definitionId,
    dateFieldNames,
    requestedDates: dates,
  })
  if (!mapped.ok) return mapped

  const payload = keepStaffSetDateFields({
    dateFieldNames: mapped.dateFieldNames,
    current: input.currentPayload,
    incoming: mapped.payload,
  })

  return {
    ok: true,
    skip: false,
    definitionId: mapped.definitionId,
    dateFieldNames: mapped.dateFieldNames,
    payload,
  }
}
