import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  collectKnownSubjectKinds,
  planInspectionHomeSummary,
  planListRunsForSubject,
} from './home-summary-rules'
import { runInspectionDoor } from './door'

describe('planListRunsForSubject', () => {
  const known = ['asset', 'fleet_vehicle']

  it('refuses an unknown subject kind (failure path)', () => {
    const planned = planListRunsForSubject({
      subjectKind: 'unknown_kind',
      subjectId: 'subj_1',
      knownSubjectKinds: known,
      runs: [],
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /Unknown subject kind/i)
  })

  it('refuses an empty subject kind (failure path)', () => {
    const planned = planListRunsForSubject({
      subjectKind: '  ',
      subjectId: 'subj_1',
      knownSubjectKinds: known,
      runs: [],
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /Subject kind/i)
  })

  it('refuses an empty subject id (failure path)', () => {
    const planned = planListRunsForSubject({
      subjectKind: 'asset',
      subjectId: '  ',
      knownSubjectKinds: known,
      runs: [],
    })
    assert.equal(planned.ok, false)
    if (planned.ok) return
    assert.match(planned.error, /Subject id/i)
  })

  it('returns an empty list for a known kind with no runs (success path)', () => {
    const planned = planListRunsForSubject({
      subjectKind: 'asset',
      subjectId: 'subj_1',
      knownSubjectKinds: known,
      runs: [
        {
          id: 'a',
          subjectKind: 'asset',
          subjectId: 'subj_2',
        },
      ],
    })
    assert.equal(planned.ok, true)
    if (!planned.ok) return
    assert.deepEqual(planned.runs, [])
  })

  it('returns runs for that kind and id only (success path)', () => {
    const planned = planListRunsForSubject({
      subjectKind: 'asset',
      subjectId: 'subj_1',
      knownSubjectKinds: known,
      runs: [
        { id: 'a', subjectKind: 'asset', subjectId: 'subj_1' },
        { id: 'b', subjectKind: 'asset', subjectId: 'subj_2' },
        { id: 'c', subjectKind: 'fleet_vehicle', subjectId: 'subj_1' },
      ],
    })
    assert.equal(planned.ok, true)
    if (!planned.ok) return
    assert.deepEqual(
      planned.runs.map((row) => row.id),
      ['a'],
    )
  })
})

describe('planInspectionHomeSummary', () => {
  it('counts unfinished and failed; pass is not a row (success path)', () => {
    const rows = planInspectionHomeSummary([
      { result: 'incomplete' },
      { result: 'incomplete' },
      { result: 'fail' },
      { result: 'pass' },
      { result: 'pass' },
    ])
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]))
    assert.equal(byKey['inspection.unfinished']?.count, 2)
    assert.equal(byKey['inspection.unfinished']?.tone, 'warning')
    assert.equal(byKey['inspection.unfinished']?.href, '/admin/inspection')
    assert.equal(byKey['inspection.failed']?.count, 1)
    assert.equal(byKey['inspection.failed']?.tone, 'warning')
    assert.equal(byKey['inspection.failed']?.href, '/admin/inspection')
    assert.equal(rows.some((row) => row.key.includes('pass')), false)
    assert.equal(rows.length, 2)
  })

  it('uses default tone when unfinished and failed counts are zero (success path)', () => {
    const rows = planInspectionHomeSummary([{ result: 'pass' }])
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]))
    assert.equal(byKey['inspection.unfinished']?.count, 0)
    assert.equal(byKey['inspection.unfinished']?.tone, 'default')
    assert.equal(byKey['inspection.failed']?.count, 0)
    assert.equal(byKey['inspection.failed']?.tone, 'default')
  })
})

describe('collectKnownSubjectKinds', () => {
  it('dedupes and skips empty kinds (success path)', () => {
    assert.deepEqual(
      collectKnownSubjectKinds([
        { subjectKind: 'asset' },
        { subjectKind: ' asset ' },
        { subjectKind: '' },
        { subjectKind: 'fleet_vehicle' },
      ]),
      ['asset', 'fleet_vehicle'],
    )
  })
})

describe('runInspectionDoor pack-off gate for I4', () => {
  it('returns disabled for listRunsForSubject / getHomeSummary and does not run work (failure path)', async () => {
    let called = 0
    const list = await runInspectionDoor(false, () => {
      called += 1
      return { ok: true, runs: [] }
    })
    const home = await runInspectionDoor(false, () => {
      called += 1
      return []
    })
    assert.deepEqual(list, { ok: false, reason: 'disabled' })
    assert.deepEqual(home, { ok: false, reason: 'disabled' })
    assert.equal(called, 0)
  })
})
