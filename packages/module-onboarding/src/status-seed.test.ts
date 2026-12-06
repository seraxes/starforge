import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  CONTRACT_REQUIRED_FIELD_KEYS,
  planEnsureSeededStatuses,
  SEEDED_STATUSES,
  SEEDED_UNLOCK_EDGES,
} from './status-seed'

const BASE_KEYS = ['recruiting', 'active', 'inactive', 'closed', 'banned'] as const
const PRIMEONE_KEYS = [
  'recruiting',
  'contact_made',
  'exam_booking',
  'trial',
  'contract',
  'active',
  'inactive',
  'closed',
  'banned',
] as const

describe('onboarding status seed — insert missing keys', () => {
  it('inserts a missing contact_made row and leaves existing recruiting / active out', () => {
    const plan = planEnsureSeededStatuses({
      existingKeys: [...BASE_KEYS],
      existingUnlockKeyPairs: [],
    })

    const keys = plan.statusesToInsert.map((row) => row.key)
    assert.deepEqual(keys, ['contact_made', 'exam_booking', 'trial', 'contract'])
    assert.equal(
      plan.statusesToInsert.some((row) => row.key === 'recruiting'),
      false,
    )
    assert.equal(
      plan.statusesToInsert.some((row) => row.key === 'active'),
      false,
    )

    const contact = plan.statusesToInsert.find((row) => row.key === 'contact_made')
    assert.ok(contact)
    assert.equal(contact.name, 'Contact made')
    assert.equal(contact.phase, 'recruiting')
    assert.equal(contact.bookable, false)
    assert.equal(contact.whoMayEdit, 'both')
    assert.equal(contact.formDefinitionId, '')
    assert.equal(contact.waitsForRequiredIcons, false)
    assert.deepEqual(contact.requiredFieldKeys, [])
  })

  it('contract insert waits for required icons and carries the field keys', () => {
    const plan = planEnsureSeededStatuses({
      existingKeys: [...BASE_KEYS],
      existingUnlockKeyPairs: [],
    })
    const contract = plan.statusesToInsert.find((row) => row.key === 'contract')
    assert.ok(contract)
    assert.equal(contract.waitsForRequiredIcons, true)
    assert.deepEqual(contract.requiredFieldKeys, [...CONTRACT_REQUIRED_FIELD_KEYS])
    assert.equal(contract.formDefinitionId, '')
    assert.ok(contract.requiredFieldKeys.length > 0)
  })

  it('plans the five PrimeOne edges once keys are present', () => {
    const plan = planEnsureSeededStatuses({
      existingKeys: [...BASE_KEYS],
      existingUnlockKeyPairs: [],
    })
    assert.deepEqual(plan.unlockKeyPairsToInsert, [...SEEDED_UNLOCK_EDGES])
    assert.equal(plan.unlockKeyPairsToInsert.length, 5)
  })
})

describe('onboarding status seed — idempotent / no rewrite', () => {
  it('a second run inserts no status and no edge', () => {
    const plan = planEnsureSeededStatuses({
      existingKeys: [...PRIMEONE_KEYS],
      existingUnlockKeyPairs: [...SEEDED_UNLOCK_EDGES],
    })
    assert.deepEqual(plan.statusesToInsert, [])
    assert.deepEqual(plan.unlockKeyPairsToInsert, [])
  })

  it('does not rewrite an existing recruiting or active row when specs differ', () => {
    const plan = planEnsureSeededStatuses({
      existingKeys: [...PRIMEONE_KEYS],
      existingUnlockKeyPairs: [...SEEDED_UNLOCK_EDGES],
    })
    assert.equal(
      plan.statusesToInsert.some((row) => row.key === 'recruiting' || row.key === 'active'),
      false,
    )
    const recruiting = SEEDED_STATUSES.find((row) => row.key === 'recruiting')
    const active = SEEDED_STATUSES.find((row) => row.key === 'active')
    assert.ok(recruiting)
    assert.ok(active)
    // Planner has no update list — existing rows are never patched.
    assert.equal('statusesToUpdate' in plan, false)
  })

  it('skips an unlock pair that already exists and still adds the rest', () => {
    const plan = planEnsureSeededStatuses({
      existingKeys: [...PRIMEONE_KEYS],
      existingUnlockKeyPairs: [{ fromKey: 'recruiting', toKey: 'contact_made' }],
    })
    assert.deepEqual(plan.statusesToInsert, [])
    assert.deepEqual(plan.unlockKeyPairsToInsert, [
      { fromKey: 'contact_made', toKey: 'exam_booking' },
      { fromKey: 'exam_booking', toKey: 'trial' },
      { fromKey: 'trial', toKey: 'contract' },
      { fromKey: 'contract', toKey: 'active' },
    ])
  })

  it('does not invent edges for inactive, closed, or banned', () => {
    const plan = planEnsureSeededStatuses({
      existingKeys: [...PRIMEONE_KEYS],
      existingUnlockKeyPairs: [],
    })
    for (const edge of plan.unlockKeyPairsToInsert) {
      assert.notEqual(edge.fromKey, 'inactive')
      assert.notEqual(edge.toKey, 'inactive')
      assert.notEqual(edge.fromKey, 'closed')
      assert.notEqual(edge.toKey, 'closed')
      assert.notEqual(edge.fromKey, 'banned')
      assert.notEqual(edge.toKey, 'banned')
    }
  })
})
