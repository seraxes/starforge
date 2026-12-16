/**
 * Pure PrimeOne shift-type catalog seed planner (Fleet slice 2).
 * Inserts missing keys only; never rewrites an existing row.
 */

export type SeededShiftTypeSpec = {
  id: string
  key: string
  label: string
  managerOnly: boolean
  sortOrder: number
}

/** Driver-visible and manager-only seeds. Staff may add more later. */
export const SEEDED_SHIFT_TYPES: ReadonlyArray<SeededShiftTypeSpec> = [
  { id: 'stype_3tour', key: '3tour', label: '3 tour', managerOnly: false, sortOrder: 10 },
  { id: 'stype_4tour', key: '4tour', label: '4 tour', managerOnly: false, sortOrder: 20 },
  { id: 'stype_express', key: 'express', label: 'Express', managerOnly: false, sortOrder: 30 },
  { id: 'stype_1tour', key: '1tour', label: '1 tour', managerOnly: true, sortOrder: 40 },
  { id: 'stype_2tour', key: '2tour', label: '2 tour', managerOnly: true, sortOrder: 50 },
  {
    id: 'stype_regional',
    key: 'regional',
    label: 'Regional',
    managerOnly: true,
    sortOrder: 60,
  },
  {
    id: 'stype_regional_city',
    key: 'regional_city',
    label: 'Regional city',
    managerOnly: true,
    sortOrder: 70,
  },
]

export type ShiftTypeSeedPlan = {
  inserts: SeededShiftTypeSpec[]
}

/** Plan inserts for keys that are not already present. */
export function planShiftTypeSeed(
  existingKeys: readonly string[],
): ShiftTypeSeedPlan {
  const have = new Set(existingKeys.map((k) => k.trim()).filter(Boolean))
  return {
    inserts: SEEDED_SHIFT_TYPES.filter((row) => !have.has(row.key)),
  }
}
