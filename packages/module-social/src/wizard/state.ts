import type {
  WizardState,
  WizardStepDefinition,
  WizardStepStatus,
} from './types'

export function wizardStepStatus(
  statuses: Record<string, WizardStepStatus>,
  stepId: string | undefined,
): WizardStepStatus {
  if (!stepId) return 'untouched'
  return statuses[stepId] ?? 'untouched'
}

function statusesForSteps(
  steps: readonly { id: string }[],
  fill: (index: number, id: string) => WizardStepStatus,
  previous?: Record<string, WizardStepStatus>,
): Record<string, WizardStepStatus> {
  const next: Record<string, WizardStepStatus> = {}
  steps.forEach((step, index) => {
    next[step.id] = previous?.[step.id] ?? fill(index, step.id)
  })
  return next
}

/** Highest consecutive completed index (`valid` | `skipped`) from the start; `-1` when none. */
export function furthestValidIndex(
  steps: readonly { id: string }[],
  statuses: Record<string, WizardStepStatus>,
): number {
  let furthest = -1
  for (let i = 0; i < steps.length; i += 1) {
    const status = wizardStepStatus(statuses, steps[i]?.id)
    if (status === 'valid' || status === 'skipped') {
      furthest = i
      continue
    }
    break
  }
  return furthest
}

/** Forward may reach this index (furthest completed + 1), clamped to the last step. */
export function maxReachableIndex(
  statuses: Record<string, WizardStepStatus>,
  steps: readonly { id: string }[],
): number {
  if (steps.length <= 0) return 0
  return Math.min(furthestValidIndex(steps, statuses) + 1, steps.length - 1)
}

export function createWizardState<TValues extends Record<string, unknown>>(
  steps: readonly WizardStepDefinition<TValues>[],
  initialValues?: Partial<TValues>,
): WizardState<TValues> {
  return {
    values: { ...(initialValues ?? {}) } as TValues,
    currentIndex: 0,
    statuses: statusesForSteps(steps, () => 'untouched'),
  }
}

/**
 * Resume from a URL step id. Earlier steps become `skipped` so forward gating
 * still works after a refresh that lost local values.
 */
export function hydrateWizardFromStepId<TValues extends Record<string, unknown>>(
  steps: readonly WizardStepDefinition<TValues>[],
  stepId: string | null | undefined,
  initialValues?: Partial<TValues>,
): WizardState<TValues> {
  const found = stepId
    ? steps.findIndex((step) => step.id === stepId)
    : 0
  const currentIndex = found >= 0 ? found : 0
  return {
    values: { ...(initialValues ?? {}) } as TValues,
    currentIndex,
    statuses: statusesForSteps(steps, (i) =>
      i < currentIndex ? 'skipped' : 'untouched',
    ),
  }
}

/**
 * Rebuild the step list after a category change. Statuses stay keyed by id.
 * A dropped step loses its status. A new step starts untouched.
 */
export function reconcileWizardSteps<TValues extends Record<string, unknown>>(
  previousSteps: readonly WizardStepDefinition<TValues>[],
  nextSteps: readonly WizardStepDefinition<TValues>[],
  state: WizardState<TValues>,
): WizardState<TValues> {
  const statuses = statusesForSteps(nextSteps, () => 'untouched', state.statuses)
  const currentId = previousSteps[state.currentIndex]?.id
  let currentIndex = currentId
    ? nextSteps.findIndex((step) => step.id === currentId)
    : state.currentIndex
  if (currentIndex < 0) {
    currentIndex = Math.min(state.currentIndex, Math.max(0, nextSteps.length - 1))
  }
  const maxForward = maxReachableIndex(statuses, nextSteps)
  if (currentIndex > maxForward) currentIndex = maxForward
  return { ...state, statuses, currentIndex }
}

export function validateStepAt<TValues extends Record<string, unknown>>(
  steps: readonly WizardStepDefinition<TValues>[],
  state: WizardState<TValues>,
  index: number,
): { ok: true } | { ok: false } {
  const step = steps[index]
  if (!step) return { ok: false }
  const parsed = step.schema.safeParse(state.values)
  return parsed.success ? { ok: true } : { ok: false }
}

/**
 * Single navigation entry for Back, Next, swipe, and scroll-snap.
 * Back is always allowed within the step list. Forward clamps to
 * `furthestValid + 1`.
 */
export function goTo<TValues extends Record<string, unknown>>(
  steps: readonly WizardStepDefinition<TValues>[],
  state: WizardState<TValues>,
  targetIndex: number,
): WizardState<TValues> {
  if (steps.length === 0) return state
  const maxForward = maxReachableIndex(state.statuses, steps)
  let nextIndex = Math.trunc(targetIndex)
  if (!Number.isFinite(nextIndex)) nextIndex = state.currentIndex
  if (nextIndex < 0) nextIndex = 0
  if (nextIndex > maxForward) nextIndex = maxForward
  if (nextIndex > steps.length - 1) nextIndex = steps.length - 1
  if (nextIndex === state.currentIndex) return state
  return { ...state, currentIndex: nextIndex }
}

/** Back from step 0 stays put. */
export function goBack<TValues extends Record<string, unknown>>(
  steps: readonly WizardStepDefinition<TValues>[],
  state: WizardState<TValues>,
): WizardState<TValues> {
  return goTo(steps, state, state.currentIndex - 1)
}

/**
 * Validate the current step, mark `valid` / `invalid`, and on success advance
 * via `goTo`. Returns whether the leave hook should run for the left step.
 */
export function goNext<TValues extends Record<string, unknown>>(
  steps: readonly WizardStepDefinition<TValues>[],
  state: WizardState<TValues>,
): { state: WizardState<TValues>; leftStepId: string | null } {
  const step = steps[state.currentIndex]
  if (!step) return { state, leftStepId: null }

  const parsed = step.schema.safeParse(state.values)
  if (!parsed.success) {
    return {
      state: {
        ...state,
        statuses: { ...state.statuses, [step.id]: 'invalid' },
      },
      leftStepId: null,
    }
  }

  const marked: WizardState<TValues> = {
    ...state,
    statuses: { ...state.statuses, [step.id]: 'valid' },
  }
  const advanced = goTo(steps, marked, state.currentIndex + 1)
  const left =
    advanced.currentIndex !== state.currentIndex ? step.id : null
  return { state: advanced, leftStepId: left }
}

/** Optional step: mark `skipped` and advance. Required steps are refused. */
export function skipOptionalStep<TValues extends Record<string, unknown>>(
  steps: readonly WizardStepDefinition<TValues>[],
  state: WizardState<TValues>,
): { state: WizardState<TValues>; leftStepId: string | null } {
  const step = steps[state.currentIndex]
  if (!step?.optional) return { state, leftStepId: null }

  const marked: WizardState<TValues> = {
    ...state,
    statuses: { ...state.statuses, [step.id]: 'skipped' },
  }
  const advanced = goTo(steps, marked, state.currentIndex + 1)
  const left =
    advanced.currentIndex !== state.currentIndex ? step.id : null
  return { state: advanced, leftStepId: left }
}

/**
 * Merge values into the current step. When `autoAdvance` is set and the step
 * first becomes valid, advance once via `goTo`.
 */
export function setWizardValues<TValues extends Record<string, unknown>>(
  steps: readonly WizardStepDefinition<TValues>[],
  state: WizardState<TValues>,
  patch: Partial<TValues>,
): { state: WizardState<TValues>; leftStepId: string | null } {
  const step = steps[state.currentIndex]
  if (!step) return { state, leftStepId: null }

  const values = { ...state.values, ...patch } as TValues
  const withValues: WizardState<TValues> = { ...state, values }
  const parsed = step.schema.safeParse(values)
  const currentStatus = wizardStepStatus(state.statuses, step.id)
  const wasComplete = currentStatus === 'valid' || currentStatus === 'skipped'

  if (!parsed.success) {
    const statuses = { ...state.statuses }
    if (currentStatus !== 'untouched') {
      statuses[step.id] = 'invalid'
    }
    return { state: { ...withValues, statuses }, leftStepId: null }
  }

  const marked: WizardState<TValues> = {
    ...withValues,
    statuses: { ...state.statuses, [step.id]: 'valid' },
  }

  if (step.autoAdvance && !wasComplete) {
    const advanced = goTo(steps, marked, state.currentIndex + 1)
    const left =
      advanced.currentIndex !== state.currentIndex ? step.id : null
    return { state: advanced, leftStepId: left }
  }

  return { state: marked, leftStepId: null }
}

/** Shown when a leave hook fails without a message. */
export const WIZARD_LEAVE_FAILED_FALLBACK = 'Could not continue.'

export type WizardLeaveOutcome =
  | { ok: true; draftId: string | null }
  | { ok: false; error: string }

export type WizardLeaveSettlement<TValues extends Record<string, unknown>> = {
  state: WizardState<TValues>
  /** Message to show. Null clears it when `replaceError` is set. */
  error: string | null
  /**
   * When false, a same-step value edit must not wipe a server error
   * (typing the name does not dismiss the verify-email error).
   */
  replaceError: boolean
  /**
   * Draft id after a successful leave.
   * Omitted when the id must stay unchanged (failed leave, or no leave).
   */
  draftId?: string | null
  /**
   * When false, do not `router.replace`. A replace remounts the wizard
   * from the URL and drops the error.
   */
  syncUrl: boolean
}

/** Message from a failed `onLeave` (thrown Error or a plain string). */
export function wizardLeaveErrorMessage(error: unknown): string {
  if (typeof error === 'string') {
    const message = error.trim()
    if (message) return message
  }
  if (error instanceof Error) {
    const message = error.message.trim()
    if (message) return message
  }
  return WIZARD_LEAVE_FAILED_FALLBACK
}

/**
 * Apply a Next / Skip / auto-advance after the leave hook.
 * A failed leave stays on `before` and surfaces the server error.
 * No leave (empty name) keeps the attempted state so the step can show
 * its own invalid hint.
 */
export function settleWizardLeave<TValues extends Record<string, unknown>>(
  before: WizardState<TValues>,
  attempted: { state: WizardState<TValues>; leftStepId: string | null },
  outcome: WizardLeaveOutcome,
  steps?: readonly { id: string }[],
): WizardLeaveSettlement<TValues> {
  if (!attempted.leftStepId) {
    const moved = attempted.state.currentIndex !== before.currentIndex
    const currentId = steps?.[attempted.state.currentIndex]?.id
    const invalidHere = currentId
      ? wizardStepStatus(attempted.state.statuses, currentId) === 'invalid'
      : Object.values(attempted.state.statuses).includes('invalid') &&
        attempted.state.currentIndex === before.currentIndex
    return {
      state: attempted.state,
      error: null,
      replaceError: moved || invalidHere,
      syncUrl: moved,
    }
  }

  if (!outcome.ok) {
    const message = outcome.error.trim() || WIZARD_LEAVE_FAILED_FALLBACK
    return {
      state: before,
      error: message,
      replaceError: true,
      syncUrl: false,
    }
  }

  const draftId = (outcome.draftId ?? '').trim() || null
  return {
    state: attempted.state,
    error: null,
    replaceError: true,
    draftId,
    syncUrl: true,
  }
}
