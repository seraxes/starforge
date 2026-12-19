import type { ComponentType } from 'react'
import type { ZodType } from 'zod'

/** Per-step progress in the wizard state machine. */
export type WizardStepStatus = 'untouched' | 'valid' | 'invalid' | 'skipped'

/**
 * One wizard slide. `schema` is shared by the client and the server —
 * the same Zod type validates both surfaces.
 */
export type WizardStepDefinition<TValues extends Record<string, unknown> = Record<string, unknown>> =
  {
    id: string
    title: string
    /** Shared client/server schema for this step’s fields. */
    schema: ZodType
    component: ComponentType<WizardStepComponentProps<TValues>>
    optional?: boolean
    /** When the step first becomes valid, advance once. */
    autoAdvance?: boolean
    /**
     * Commit hook when leaving the step forward (e.g. create draft).
     * May return a new `draftId` so the shell switches to the draft resume URL.
     */
    onLeave?: (
      ctx: WizardLeaveContext<TValues>,
    ) => void | Promise<void | WizardLeaveResult>
  }

export type WizardLeaveResult = {
  draftId?: string | null
}

export type WizardLeaveContext<TValues extends Record<string, unknown> = Record<string, unknown>> = {
  values: TValues
  stepId: string
  draftId: string | null
}

export type WizardState<TValues extends Record<string, unknown> = Record<string, unknown>> = {
  values: TValues
  currentIndex: number
  /** Progress keyed by step id so a category change can add or drop a step. */
  statuses: Record<string, WizardStepStatus>
}

export type WizardStepComponentProps<TValues extends Record<string, unknown> = Record<string, unknown>> =
  {
    values: TValues
    status: WizardStepStatus
    draftId: string | null
    /** Returns the merged values. A second patch in the same turn sees the first. */
    setValues: (patch: Partial<TValues>) => TValues
  }

export type WizardPreviewPresentation = 'desktop' | 'peek' | 'expanded'

export type WizardPreviewProps<TValues extends Record<string, unknown> = Record<string, unknown>> = {
  values: TValues
  currentStepId: string
  draftId: string | null
  /** Desktop pane, mobile strip, or the full-screen mobile preview. */
  presentation?: WizardPreviewPresentation
  onExpandPreview?: () => void
  onClosePreview?: () => void
}
