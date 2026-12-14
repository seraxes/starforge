export type {
  WizardLeaveContext,
  WizardLeaveResult,
  WizardPreviewProps,
  WizardState,
  WizardStepComponentProps,
  WizardStepDefinition,
  WizardStepStatus,
} from './types'

export {
  WIZARD_LEAVE_FAILED_FALLBACK,
  createWizardState,
  furthestValidIndex,
  goBack,
  goNext,
  goTo,
  hydrateWizardFromStepId,
  maxReachableIndex,
  setWizardValues,
  settleWizardLeave,
  skipOptionalStep,
  validateStepAt,
  wizardLeaveErrorMessage,
} from './state'
export type { WizardLeaveOutcome, WizardLeaveSettlement } from './state'

export {
  PAGE_WIZARD_DRAFT_BASE,
  PAGE_WIZARD_NEW_BASE,
  pageWizardDraftHref,
  pageWizardNewHref,
  parsePageWizardPath,
} from './paths'
export type { PageWizardPath } from './paths'

// Client UI (`WizardShell`, `dummy-steps`, `page-steps`) is imported from its
// own files. This barrel stays server-safe (paths / state / types only) so
// public pages can import href helpers without pulling `'use client'` modules
// into the RSC graph (Turbopack panics on that mix).
