import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  openStatusIdsAfterEntering,
  personCardStepStatusIds,
  statusIsUsedByUnlockEdge,
  unlockTargetsForStatus,
  validateStatusUnlockEdge,
} from './status-unlocks'

const known = ['recruiting', 'exam', 'trial', 'contract', 'active']

describe('onboarding status unlocks — edge validation', () => {
  it('refuses a self-edge', () => {
    const result = validateStatusUnlockEdge({
      fromStatusId: 'exam',
      toStatusId: 'exam',
      knownStatusIds: known,
      existingPairs: [],
    })
    assert.equal(result.ok, false)
    if (!result.ok) {
      assert.match(result.error, /cannot unlock itself/i)
    }
  })

  it('refuses an unknown from or to status', () => {
    const unknownFrom = validateStatusUnlockEdge({
      fromStatusId: 'missing',
      toStatusId: 'exam',
      knownStatusIds: known,
      existingPairs: [],
    })
    assert.equal(unknownFrom.ok, false)
    if (!unknownFrom.ok) {
      assert.match(unknownFrom.error, /from status/i)
    }

    const unknownTo = validateStatusUnlockEdge({
      fromStatusId: 'exam',
      toStatusId: 'missing',
      knownStatusIds: known,
      existingPairs: [],
    })
    assert.equal(unknownTo.ok, false)
    if (!unknownTo.ok) {
      assert.match(unknownTo.error, /to status/i)
    }
  })

  it('refuses a duplicate pair and accepts a new edge', () => {
    const duplicate = validateStatusUnlockEdge({
      fromStatusId: 'exam',
      toStatusId: 'contract',
      knownStatusIds: known,
      existingPairs: [{ fromStatusId: 'exam', toStatusId: 'contract' }],
    })
    assert.equal(duplicate.ok, false)
    if (!duplicate.ok) {
      assert.match(duplicate.error, /already exists/i)
    }

    const ok = validateStatusUnlockEdge({
      fromStatusId: 'exam',
      toStatusId: 'contract',
      knownStatusIds: known,
      existingPairs: [],
    })
    assert.deepEqual(ok, {
      ok: true,
      fromStatusId: 'exam',
      toStatusId: 'contract',
    })
  })
})

describe('onboarding status unlocks — enter step opens targets', () => {
  it('entering a step with an unlock opens the target and leaves the previous step open', () => {
    const next = openStatusIdsAfterEntering({
      previousOpenStatusIds: ['recruiting'],
      enteredStatusId: 'exam',
      unlockTargetStatusIds: unlockTargetsForStatus('exam', [
        { fromStatusId: 'exam', toStatusId: 'contract' },
        { fromStatusId: 'trial', toStatusId: 'active' },
      ]),
    })
    assert.deepEqual(next, ['recruiting', 'exam', 'contract'])
  })

  it('does not move the main step to the unlock target', () => {
    const steps = personCardStepStatusIds({
      mainStatusId: 'exam',
      openStatusIds: ['recruiting', 'exam', 'contract'],
    })
    assert.equal(steps.mainStatusId, 'exam')
    assert.deepEqual(steps.otherOpenStatusIds, ['recruiting', 'contract'])
  })

  it('first enter with no previous opens still opens the entered step and targets', () => {
    const next = openStatusIdsAfterEntering({
      previousOpenStatusIds: [],
      enteredStatusId: 'recruiting',
      unlockTargetStatusIds: ['contract'],
    })
    assert.deepEqual(next, ['recruiting', 'contract'])
  })
})

describe('onboarding status unlocks — delete gate', () => {
  it('refuses deleting a status used by an edge as from or to', () => {
    const edges = [
      { fromStatusId: 'exam', toStatusId: 'contract' },
      { fromStatusId: 'trial', toStatusId: 'active' },
    ]
    assert.equal(
      statusIsUsedByUnlockEdge({ statusId: 'exam', edges }),
      true,
    )
    assert.equal(
      statusIsUsedByUnlockEdge({ statusId: 'contract', edges }),
      true,
    )
    assert.equal(
      statusIsUsedByUnlockEdge({ statusId: 'recruiting', edges }),
      false,
    )
  })
})
