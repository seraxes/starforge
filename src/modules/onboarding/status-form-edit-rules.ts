/**
 * Pure who-may-edit rules for the status Forms definition.
 * Onboarding stores the audience on the status; Forms owns the submission.
 * Unit tests hit this module without a database.
 */

/** Who may edit the status form: the driver, a manager, or both. */
export const ONBOARDING_FORM_EDITOR_AUDIENCES = ['driver', 'manager', 'both'] as const

export type OnboardingFormEditorAudience =
  (typeof ONBOARDING_FORM_EDITOR_AUDIENCES)[number]

const AUDIENCE_SET = new Set<string>(ONBOARDING_FORM_EDITOR_AUDIENCES)

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

export function isOnboardingFormEditorAudience(
  raw: unknown,
): raw is OnboardingFormEditorAudience {
  return AUDIENCE_SET.has(asTrimmed(raw))
}

/**
 * Normalize a stored / form audience. Blank → both (existing statuses stay open).
 * Unknown non-empty values are returned as-is so mayEdit can refuse them.
 */
export function normalizeFormEditorAudience(raw: unknown): string {
  const value = asTrimmed(raw)
  return value || 'both'
}

/**
 * Validate an audience for status create/update. Blank → both.
 * Unknown values are refused.
 */
export function validateFormEditorAudience(
  raw: unknown,
): { ok: true; value: OnboardingFormEditorAudience } | { ok: false; error: string } {
  const value = normalizeFormEditorAudience(raw)
  if (!isOnboardingFormEditorAudience(value)) {
    return {
      ok: false,
      error: `Who may edit must be one of: ${ONBOARDING_FORM_EDITOR_AUDIENCES.join(', ')}.`,
    }
  }
  return { ok: true, value }
}

export type MayEditStatusFormInput = {
  /** Status who-may-edit value (`driver` | `manager` | `both`). */
  audience: unknown
  viewerUserId: unknown
  subjectUserId: unknown
  /** App admin bypass — additive. */
  isAppAdmin?: boolean
  /** `admin.onboarding` edit bypass — additive. */
  hasOnboardingEdit?: boolean
}

/**
 * Whether the viewer may edit the subject’s current-status form.
 *
 * - Subject may edit when audience is `driver` or `both`.
 * - A manager who is not the subject may edit when audience is `manager` or `both`.
 * - Subject is refused on a manager-only form.
 * - A manager is refused on a driver-only form.
 * - App admin and `admin.onboarding` edit may edit every audience (staff bypass).
 * - Unknown audience refuses unless the bypass applies.
 */
export function mayEditStatusForm(input: MayEditStatusFormInput): boolean {
  if (input.isAppAdmin === true || input.hasOnboardingEdit === true) return true

  const audience = normalizeFormEditorAudience(input.audience)
  if (!isOnboardingFormEditorAudience(audience)) return false

  const viewerUserId = asTrimmed(input.viewerUserId)
  const subjectUserId = asTrimmed(input.subjectUserId)
  if (!viewerUserId || !subjectUserId) return false

  const isSubject = viewerUserId === subjectUserId
  if (isSubject) return audience === 'driver' || audience === 'both'
  // Manager path: viewer is not the subject.
  return audience === 'manager' || audience === 'both'
}
