/**
 * Pure PrimeOne Support kind-catalog seed planner (Support S2).
 * Inserts missing keys only; never rewrites an existing row.
 * Deactivated rows keep enabled false — re-seed does not turn them back on.
 */

import {
  DEFAULT_STATUS_LABELS,
  type SupportStatusLabels,
  type SupportWhoMayOpen,
} from './kind-rules'

export type SeededSupportKindSpec = {
  id: string
  key: string
  label: string
  whoMayOpen: SupportWhoMayOpen
  formDefinitionId: string
  dueHours: number
  statusLabels: SupportStatusLabels
  sortOrder: number
}

function labels(
  overrides: Partial<SupportStatusLabels> = {},
): SupportStatusLabels {
  return { ...DEFAULT_STATUS_LABELS, ...overrides }
}

/** Stable Forms definition ids for seeded kinds. */
export const SUPPORT_KIND_FORM_IDS = {
  vehicle_fault: 'support-vehicle-fault',
  damage: 'support-damage',
  work_problem: 'support-work-problem',
  delay_report: 'support-delay-report',
  shift_change: 'support-shift-change',
  workwear: 'support-workwear',
  general: 'support-general',
} as const

/** Seed rows — insert when the key is absent. Existing rows are left alone. */
export const SEEDED_SUPPORT_KINDS: ReadonlyArray<SeededSupportKindSpec> = [
  {
    id: 'skind_vehicle_fault',
    key: 'vehicle_fault',
    label: 'Vehicle fault',
    whoMayOpen: 'both',
    formDefinitionId: SUPPORT_KIND_FORM_IDS.vehicle_fault,
    dueHours: 24,
    statusLabels: labels(),
    sortOrder: 10,
  },
  {
    id: 'skind_damage',
    key: 'damage',
    label: 'Damage',
    whoMayOpen: 'both',
    formDefinitionId: SUPPORT_KIND_FORM_IDS.damage,
    dueHours: 24,
    statusLabels: labels(),
    sortOrder: 20,
  },
  {
    id: 'skind_work_problem',
    key: 'work_problem',
    label: 'Work problem',
    whoMayOpen: 'driver',
    formDefinitionId: SUPPORT_KIND_FORM_IDS.work_problem,
    dueHours: 24,
    statusLabels: labels(),
    sortOrder: 30,
  },
  {
    id: 'skind_delay_report',
    key: 'delay_report',
    label: 'Delay report',
    whoMayOpen: 'driver',
    formDefinitionId: SUPPORT_KIND_FORM_IDS.delay_report,
    dueHours: 24,
    statusLabels: labels({
      new: 'Submitted',
      in_progress: 'Forwarded',
      done: 'Accepted',
    }),
    sortOrder: 40,
  },
  {
    id: 'skind_shift_change',
    key: 'shift_change',
    label: 'Shift change',
    whoMayOpen: 'driver',
    formDefinitionId: SUPPORT_KIND_FORM_IDS.shift_change,
    dueHours: 24,
    statusLabels: labels(),
    sortOrder: 50,
  },
  {
    id: 'skind_workwear',
    key: 'workwear',
    label: 'Workwear request',
    whoMayOpen: 'driver',
    formDefinitionId: SUPPORT_KIND_FORM_IDS.workwear,
    dueHours: 24,
    statusLabels: labels({
      new: 'Requested',
      in_progress: 'Ordered',
      done: 'Handed over',
    }),
    sortOrder: 60,
  },
  {
    id: 'skind_general',
    key: 'general',
    label: 'General question',
    whoMayOpen: 'driver',
    formDefinitionId: SUPPORT_KIND_FORM_IDS.general,
    dueHours: 24,
    statusLabels: labels(),
    sortOrder: 70,
  },
]

export type SupportKindSeedPlan = {
  inserts: SeededSupportKindSpec[]
}

/** Plan inserts for keys that are not already present. */
export function planSupportKindSeed(
  existingKeys: readonly string[],
): SupportKindSeedPlan {
  const have = new Set(existingKeys.map((k) => k.trim()).filter(Boolean))
  return {
    inserts: SEEDED_SUPPORT_KINDS.filter((row) => !have.has(row.key)),
  }
}
