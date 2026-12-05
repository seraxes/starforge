import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  pickFormSubmissionForUser,
  pickLatestFormSubmissionForUser,
  type FormSubmissionLookupRow,
} from './submission-lookup'

function row(
  partial: Partial<FormSubmissionLookupRow> &
    Pick<FormSubmissionLookupRow, 'id' | 'userId' | 'definitionId' | 'createdAt'>,
): FormSubmissionLookupRow {
  return {
    payload: partial.payload ?? { answer: partial.id },
    ...partial,
  }
}

describe('pickLatestFormSubmissionForUser', () => {
  it('returns the matching user’s newest payload when two rows exist for that pair', () => {
    const older = row({
      id: 'sub-old',
      userId: 'user-a',
      definitionId: 'def-1',
      payload: { step: 'first' },
      createdAt: new Date('2026-01-01T10:00:00.000Z'),
    })
    const newer = row({
      id: 'sub-new',
      userId: 'user-a',
      definitionId: 'def-1',
      payload: { step: 'second' },
      createdAt: new Date('2026-01-02T10:00:00.000Z'),
    })

    const got = pickLatestFormSubmissionForUser('user-a', 'def-1', [older, newer])
    assert.ok(got)
    assert.equal(got.id, 'sub-new')
    assert.equal(got.userId, 'user-a')
    assert.equal(got.definitionId, 'def-1')
    assert.deepEqual(got.payload, { step: 'second' })
    assert.equal(got.createdAt.toISOString(), '2026-01-02T10:00:00.000Z')
  })

  it('hides another user’s submission for the same definition', () => {
    const other = row({
      id: 'sub-other',
      userId: 'user-b',
      definitionId: 'def-1',
      payload: { secret: 'nope' },
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
    })
    const mine = row({
      id: 'sub-mine',
      userId: 'user-a',
      definitionId: 'def-1',
      payload: { secret: 'ok' },
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    })

    const got = pickLatestFormSubmissionForUser('user-a', 'def-1', [other, mine])
    assert.ok(got)
    assert.equal(got.id, 'sub-mine')
    assert.deepEqual(got.payload, { secret: 'ok' })

    const onlyOther = pickLatestFormSubmissionForUser('user-a', 'def-1', [other])
    assert.equal(onlyOther, null)
  })

  it('returns null for empty user, empty definition, and no matching row', () => {
    const sample = row({
      id: 'sub-1',
      userId: 'user-a',
      definitionId: 'def-1',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    })

    assert.equal(pickLatestFormSubmissionForUser('', 'def-1', [sample]), null)
    assert.equal(pickLatestFormSubmissionForUser('   ', 'def-1', [sample]), null)
    assert.equal(pickLatestFormSubmissionForUser('user-a', '', [sample]), null)
    assert.equal(pickLatestFormSubmissionForUser('user-a', '  ', [sample]), null)
    assert.equal(pickLatestFormSubmissionForUser('user-a', 'def-1', []), null)
    assert.equal(
      pickLatestFormSubmissionForUser('user-a', 'def-missing', [sample]),
      null,
    )
  })
})

describe('pickFormSubmissionForUser', () => {
  it('returns the row when the user id matches (success path)', () => {
    const sample = row({
      id: 'sub-1',
      userId: 'user-a',
      definitionId: 'def-1',
      payload: { kind: 'drop' },
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    })
    const got = pickFormSubmissionForUser('user-a', 'sub-1', sample)
    assert.ok(got)
    assert.equal(got.id, 'sub-1')
    assert.equal(got.userId, 'user-a')
    assert.deepEqual(got.payload, { kind: 'drop' })
  })

  it('returns null for another user, empty ids, or a missing row (failure path)', () => {
    const sample = row({
      id: 'sub-1',
      userId: 'user-a',
      definitionId: 'def-1',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    })
    assert.equal(pickFormSubmissionForUser('user-b', 'sub-1', sample), null)
    assert.equal(pickFormSubmissionForUser('', 'sub-1', sample), null)
    assert.equal(pickFormSubmissionForUser('user-a', '', sample), null)
    assert.equal(pickFormSubmissionForUser('user-a', 'sub-other', sample), null)
    assert.equal(pickFormSubmissionForUser('user-a', 'sub-1', null), null)
  })
})
