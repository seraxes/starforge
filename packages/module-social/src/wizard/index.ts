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
  reconcileWizardSteps,
  setWizardValues,
  settleWizardLeave,
  skipOptionalStep,
  validateStepAt,
  wizardLeaveErrorMessage,
  wizardStepStatus,
} from './state'
export type { WizardLeaveOutcome, WizardLeaveSettlement } from './state'

export {
  GROUP_WIZARD_DRAFT_BASE,
  GROUP_WIZARD_NEW_BASE,
  PAGE_WIZARD_DRAFT_BASE,
  PAGE_WIZARD_NEW_BASE,
  groupWizardDraftHref,
  groupWizardNewHref,
  pageWizardDraftHref,
  pageWizardNewHref,
  parseGroupWizardPath,
  parsePageWizardPath,
  wizardDraftHref,
  wizardNewHref,
} from './paths'
export type { GroupWizardPath, PageWizardPath, WizardKind, WizardPath } from './paths'

// Client UI (`WizardShell`, `dummy-steps`, `page-steps`) is imported from its
// own files. This barrel stays server-safe (paths / state / types only) so
// public pages can import href helpers without pulling `'use client'` modules
// into the RSC graph (Turbopack panics on that mix).
