import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  GROUP_RANK_CAP,
  addGroupRankDraft,
  applyAssignableRanks,
  emptyGroupRankDraft,
  groupRankDraftsReadyToSave,
  isNewGroupRankId,
  remapAssignableRankIds,
} from './group-rank-acl'

function seeded(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    ...emptyGroupRankDraft(`rank-${index + 1}`),
    name: `Rank ${index + 1}`,
  }))
}

describe('group rank ACL matrix', () => {
  it('adds a rank as a new matrix row (success path)', () => {
    const start = seeded(6)
    const added = addGroupRankDraft(start, 'new:rank-7')
    assert.equal(added.ok, true)
    if (!added.ok) return
    assert.equal(added.ranks.length, 7)
    assert.equal(added.ranks[6]?.id, 'new:rank-7')
    assert.equal(added.ranks[6]?.name, '')
    assert.equal(isNewGroupRankId(added.ranks[6]!.id), true)
    assert.equal(groupRankDraftsReadyToSave(added.ranks), false)

    const named = added.ranks.map((rank, index) =>
      index === 6 ? { ...rank, name: 'Scout' } : rank,
    )
    assert.equal(groupRankDraftsReadyToSave(named), true)

    const officer = applyAssignableRanks(named[1]!, ['rank-3', 'new:rank-7'])
    assert.equal(officer.canSetRank, true)
    assert.deepEqual(officer.assignableRankIds, ['rank-3', 'new:rank-7'])

    const remapped = remapAssignableRankIds(
      named.map((rank, index) => (index === 1 ? officer : rank)),
      new Map([['new:rank-7', 'rank-7']]),
    )
    assert.equal(remapped[6]?.id, 'rank-7')
    assert.deepEqual(remapped[1]?.assignableRankIds, ['rank-3', 'rank-7'])
  })

  it('refuses an eleventh rank and clears Set rank when no ids remain (failure path)', () => {
    const full = seeded(GROUP_RANK_CAP)
    assert.deepEqual(addGroupRankDraft(full, 'new:rank-11'), {
      ok: false,
      reason: 'rank_cap',
    })
    assert.equal(groupRankDraftsReadyToSave(full), true)
    assert.equal(groupRankDraftsReadyToSave([]), false)

    const cleared = applyAssignableRanks(
      {
        ...emptyGroupRankDraft('rank-1'),
        name: 'Officer',
        canSetRank: true,
        assignableRankIds: ['rank-2'],
      },
      [],
    )
    assert.equal(cleared.canSetRank, false)
    assert.deepEqual(cleared.assignableRankIds, [])
  })
})
