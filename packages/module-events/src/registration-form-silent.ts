/**
 * Silent event signup vs showing the registration form.
 * Client-safe so unit tests do not need a database.
 *
 * Basic user data: name, email, phone, plus default event fields
 * (guests, attendance, notes) and injected ids / coupon.
 * Extra required fields, required terms, or captcha mean the form must be shown.
 */

export const EVENT_REGISTRATION_BASIC_FIELD_NAMES = [
  'name',
  'email',
  'phone',
  'guests',
  'attendance',
  'notes',
  'event_id',
  'ticket_tier_id',
  'coupon_code',
] as const

export type EventRegistrationFieldLike = {
  name?: string | null
  type?: string | null
  required?: boolean | null
}

function fieldName(field: EventRegistrationFieldLike): string {
  return String(field.name ?? '').trim()
}

function fieldType(field: EventRegistrationFieldLike): string {
  return String(field.type ?? '').trim()
}

/**
 * True when the event form has extra required fields beyond basic user data.
 * Optional extras do not block silent signup. Captcha and required terms do.
 */
export function eventRegistrationFormHasExtraFields(
  fields: readonly EventRegistrationFieldLike[],
): boolean {
  const basic = new Set<string>(EVENT_REGISTRATION_BASIC_FIELD_NAMES)
  for (const field of fields) {
    const type = fieldType(field)
    const name = fieldName(field)
    if (type === 'hidden') continue
    if (type === 'captcha') return true
    if (name === 'accept_terms' && field.required) return true
    if (!field.required) continue
    if (!name) return true
    if (!basic.has(name)) return true
  }
  return false
}

/**
 * Silent one-click is allowed only for a signed-in member whose event form
 * stays on basic user data and whose profile already has name and email.
 * Guests always see the form. Extra fields always show the form.
 */
export function decideEventRegistrationSilent(input: {
  signedIn: boolean
  hasExtraFields: boolean
  hasName: boolean
  hasEmail: boolean
  phoneRequired?: boolean
  hasPhone?: boolean
}): boolean {
  if (!input.signedIn) return false
  if (input.hasExtraFields) return false
  if (!input.hasName || !input.hasEmail) return false
  if (input.phoneRequired && !input.hasPhone) return false
  return true
}

/** Header Register with ticket types and no team chosen: pick a team first when silent. */
export function decideEventRegisterOpensForm(input: {
  silent: boolean
  hasTiers: boolean
  tierChosen: boolean
}): boolean {
  if (!input.silent) return true
  if (input.hasTiers && !input.tierChosen) return false
  return false
}
