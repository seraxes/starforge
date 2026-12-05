import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { FormSubmissionForUser } from './submission-lookup'
import {
  formFileFieldHistoryKey,
  mergeFormSubmissionUpdatePayload,
  planLatestFormSubmissionUpdate,
} from './submission-update'

function latest(
  partial: Partial<FormSubmissionForUser> &
    Pick<FormSubmissionForUser, 'id' | 'userId' | 'definitionId'>,
): FormSubmissionForUser {
  return {
    payload: partial.payload ?? {},
    createdAt: partial.createdAt ?? new Date('2026-01-02T10:00:00.000Z'),
    ...partial,
  }
}

describe('mergeFormSubmissionUpdatePayload', () => {
  it('replaces a file Media id and appends the previous id onto history', () => {
    const current = { licence: 'media-old', name: 'Ada' }
    const incoming = { licence: 'media-new', name: 'Ada Lovelace' }

    const got = mergeFormSubmissionUpdatePayload(current, incoming, ['licence'])

    assert.equal(got.licence, 'media-new')
    assert.deepEqual(got[formFileFieldHistoryKey('licence')], ['media-old'])
    assert.equal(got.name, 'Ada Lovelace')
  })

  it('keeps the current Media id when the new file value is empty or omitted', () => {
    const current = {
      licence: 'media-keep',
      [formFileFieldHistoryKey('licence')]: ['media-older'],
      note: 'stay',
    }

    const omitted = mergeFormSubmissionUpdatePayload(current, { note: 'updated' }, [
      'licence',
    ])
    assert.equal(omitted.licence, 'media-keep')
    assert.deepEqual(omitted[formFileFieldHistoryKey('licence')], ['media-older'])
    assert.equal(omitted.note, 'updated')

    const empty = mergeFormSubmissionUpdatePayload(
      current,
      { licence: '', note: 'cleared-file-attempt' },
      ['licence'],
    )
    assert.equal(empty.licence, 'media-keep')
    assert.deepEqual(empty[formFileFieldHistoryKey('licence')], ['media-older'])
    assert.equal(empty.note, 'cleared-file-attempt')
  })
})

describe('planLatestFormSubmissionUpdate', () => {
  const row = latest({
    id: 'sub-new',
    userId: 'user-a',
    definitionId: 'def-1',
    payload: { licence: 'media-old', step: 'first' },
  })

  it('updates the latest row in place with the same submission id and file history', () => {
    const plan = planLatestFormSubmissionUpdate({
      userId: 'user-a',
      definitionId: 'def-1',
      definitionFound: true,
      fileFieldNames: ['licence'],
      latest: row,
      incoming: { licence: 'media-new', step: 'second' },
    })

    assert.ok(plan)
    assert.equal(plan.id, 'sub-new')
    assert.equal(plan.userId, 'user-a')
    assert.equal(plan.definitionId, 'def-1')
    assert.equal(plan.payload.licence, 'media-new')
    assert.deepEqual(plan.payload[formFileFieldHistoryKey('licence')], ['media-old'])
    assert.equal(plan.payload.step, 'second')
  })

  it('leaves an older sibling row out of the plan (only the latest id is returned)', () => {
    const older = latest({
      id: 'sub-old',
      userId: 'user-a',
      definitionId: 'def-1',
      payload: { licence: 'media-ancient', step: 'zero' },
      createdAt: new Date('2026-01-01T10:00:00.000Z'),
    })
    const newer = latest({
      id: 'sub-new',
      userId: 'user-a',
      definitionId: 'def-1',
      payload: { licence: 'media-old', step: 'first' },
    })

    const plan = planLatestFormSubmissionUpdate({
      userId: 'user-a',
      definitionId: 'def-1',
      definitionFound: true,
      fileFieldNames: ['licence'],
      latest: newer,
      incoming: { licence: 'media-new' },
    })

    assert.ok(plan)
    assert.equal(plan.id, 'sub-new')
    assert.notEqual(plan.id, older.id)
    assert.deepEqual(older.payload, { licence: 'media-ancient', step: 'zero' })
  })

  it('refuses a second user’s update so the first user’s payload stays untouched', () => {
    const first = latest({
      id: 'sub-a',
      userId: 'user-a',
      definitionId: 'def-1',
      payload: { secret: 'owner-a', licence: 'media-a' },
    })
    const snapshot = structuredClone(first.payload)

    const plan = planLatestFormSubmissionUpdate({
      userId: 'user-b',
      definitionId: 'def-1',
      definitionFound: true,
      fileFieldNames: ['licence'],
      latest: first,
      incoming: { secret: 'hijack', licence: 'media-b' },
    })

    assert.equal(plan, null)
    assert.deepEqual(first.payload, snapshot)
  })

  it('writes nothing for empty user, unknown definition, and no latest row', () => {
    assert.equal(
      planLatestFormSubmissionUpdate({
        userId: '',
        definitionId: 'def-1',
        definitionFound: true,
        fileFieldNames: [],
        latest: row,
        incoming: { step: 'x' },
      }),
      null,
    )
    assert.equal(
      planLatestFormSubmissionUpdate({
        userId: '   ',
        definitionId: 'def-1',
        definitionFound: true,
        fileFieldNames: [],
        latest: row,
        incoming: { step: 'x' },
      }),
      null,
    )
    assert.equal(
      planLatestFormSubmissionUpdate({
        userId: 'user-a',
        definitionId: 'def-1',
        definitionFound: false,
        fileFieldNames: [],
        latest: row,
        incoming: { step: 'x' },
      }),
      null,
    )
    assert.equal(
      planLatestFormSubmissionUpdate({
        userId: 'user-a',
        definitionId: 'def-1',
        definitionFound: true,
        fileFieldNames: [],
        latest: null,
        incoming: { step: 'x' },
      }),
      null,
    )
  })
})
