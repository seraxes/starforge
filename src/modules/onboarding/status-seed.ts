/**
 * Pure PrimeOne status-catalog seed planner for Onboarding slice 19.
 * Inserts missing keys only; never rewrites an existing row. Unit tests hit this
 * module without a database. ensureSeededStatuses applies the plan.
 */

import type { OnboardingStatusPhase } from './status-rules'

/** Required icon field keys on the contract step (insert only). */
export const CONTRACT_REQUIRED_FIELD_KEYS = [
  'station',
  'photo',
  'cv',
  'sole_trader',
  'tax_number',
  'driving_licence',
  'id_card',
  'address_card',
  'health_booklet',
  'contract',
] as const

export type SeededStatusSpec = {
  key: string
  name: string
  phase: OnboardingStatusPhase
  bookable: boolean
  sortOrder: number
  whoMayEdit: 'both'
  formDefinitionId: ''
  waitsForRequiredIcons: boolean
  requiredFieldKeys: ReadonlyArray<string>
}

export type SeededUnlockKeyPair = {
  fromKey: string
  toKey: string
}

/**
 * Full seed catalog. Existing keys are left alone (name / phase / bookable / form /
 * sort order are not patched). New PrimeOne recruiting steps sit between recruiting
 * and active by sort order.
 */
export const SEEDED_STATUSES: ReadonlyArray<SeededStatusSpec> = [
  {
    key: 'recruiting',
    name: 'Recruiting',
    phase: 'recruiting',
    bookable: false,
    sortOrder: 10,
    whoMayEdit: 'both',
    formDefinitionId: '',
    waitsForRequiredIcons: false,
    requiredFieldKeys: [],
  },
  {
    key: 'contact_made',
    name: 'Contact made',
    phase: 'recruiting',
    bookable: false,
    sortOrder: 12,
    whoMayEdit: 'both',
    formDefinitionId: '',
    waitsForRequiredIcons: false,
    requiredFieldKeys: [],
  },
  {
    key: 'exam_booking',
    name: 'Exam booking',
    phase: 'recruiting',
    bookable: false,
    sortOrder: 14,
    whoMayEdit: 'both',
    formDefinitionId: '',
    waitsForRequiredIcons: false,
    requiredFieldKeys: [],
  },
  {
    key: 'trial',
    name: 'Trial',
    phase: 'recruiting',
    bookable: false,
    sortOrder: 16,
    whoMayEdit: 'both',
    formDefinitionId: '',
    waitsForRequiredIcons: false,
    requiredFieldKeys: [],
  },
  {
    key: 'contract',
    name: 'Contract',
    phase: 'recruiting',
    bookable: false,
    sortOrder: 18,
    whoMayEdit: 'both',
    formDefinitionId: '',
    waitsForRequiredIcons: true,
    requiredFieldKeys: [...CONTRACT_REQUIRED_FIELD_KEYS],
  },
  {
    key: 'active',
    name: 'Active',
    phase: 'active',
    bookable: true,
    sortOrder: 20,
    whoMayEdit: 'both',
    formDefinitionId: '',
    waitsForRequiredIcons: false,
    requiredFieldKeys: [],
  },
  {
    key: 'inactive',
    name: 'Inactive',
    phase: 'inactive',
    bookable: false,
    sortOrder: 30,
    whoMayEdit: 'both',
    formDefinitionId: '',
    waitsForRequiredIcons: false,
    requiredFieldKeys: [],
  },
  {
    key: 'closed',
    name: 'Closed (visszautasítva)',
    phase: 'declined',
    bookable: false,
    sortOrder: 40,
    whoMayEdit: 'both',
    formDefinitionId: '',
    waitsForRequiredIcons: false,
    requiredFieldKeys: [],
  },
  {
    key: 'banned',
    name: 'Banned (kitiltva)',
    phase: 'banned',
    bookable: false,
    sortOrder: 50,
    whoMayEdit: 'both',
    formDefinitionId: '',
    waitsForRequiredIcons: false,
    requiredFieldKeys: [],
  },
]

/** PrimeOne main line. inactive / closed / banned stay without edges. */
export const SEEDED_UNLOCK_EDGES: ReadonlyArray<SeededUnlockKeyPair> = [
  { fromKey: 'recruiting', toKey: 'contact_made' },
  { fromKey: 'contact_made', toKey: 'exam_booking' },
  { fromKey: 'exam_booking', toKey: 'trial' },
  { fromKey: 'trial', toKey: 'contract' },
  { fromKey: 'contract', toKey: 'active' },
]

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function unlockPairKey(fromKey: string, toKey: string): string {
  return `${fromKey}\0${toKey}`
}

/**
 * Plan status inserts and unlock edges for missing keys / pairs only.
 * Does not propose updates to an existing recruiting or active row.
 */
export function planEnsureSeededStatuses(input: {
  existingKeys: ReadonlyArray<string>
  existingUnlockKeyPairs: ReadonlyArray<SeededUnlockKeyPair>
}): {
  statusesToInsert: SeededStatusSpec[]
  unlockKeyPairsToInsert: SeededUnlockKeyPair[]
} {
  const haveKeys = new Set(
    input.existingKeys.map((key) => asTrimmed(key)).filter(Boolean),
  )

  const statusesToInsert: SeededStatusSpec[] = []
  for (const seed of SEEDED_STATUSES) {
    if (haveKeys.has(seed.key)) continue
    statusesToInsert.push(seed)
    haveKeys.add(seed.key)
  }

  const haveEdges = new Set(
    input.existingUnlockKeyPairs.map((pair) =>
      unlockPairKey(asTrimmed(pair.fromKey), asTrimmed(pair.toKey)),
    ),
  )

  const unlockKeyPairsToInsert: SeededUnlockKeyPair[] = []
  for (const edge of SEEDED_UNLOCK_EDGES) {
    if (!haveKeys.has(edge.fromKey) || !haveKeys.has(edge.toKey)) continue
    const key = unlockPairKey(edge.fromKey, edge.toKey)
    if (haveEdges.has(key)) continue
    haveEdges.add(key)
    unlockKeyPairsToInsert.push({ fromKey: edge.fromKey, toKey: edge.toKey })
  }

  return { statusesToInsert, unlockKeyPairsToInsert }
}
