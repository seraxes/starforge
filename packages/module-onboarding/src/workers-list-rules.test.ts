import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  eventStackForWorker,
  latestMailLogSubject,
  latestNoteBody,
  workerMatchesWorkersFilter,
  type WorkerFilterCandidate,
} from './workers-list-rules'

function candidate(
  patch: Partial<WorkerFilterCandidate> = {},
): WorkerFilterCandidate {
  return {
    statusId: 'status_recruiting',
    events: [{ kind: 'testday', eventDate: '2026-12-04' }],
    followUpTagIds: ['tag_action'],
    ...patch,
  }
}

describe('onboarding workers list filter', () => {
  it('returns the person when the filter set is empty', () => {
    assert.equal(workerMatchesWorkersFilter(candidate(), {}), true)
    assert.equal(workerMatchesWorkersFilter(candidate(), undefined), true)
    assert.equal(
      workerMatchesWorkersFilter(candidate(), {
        statusId: '  ',
        eventKind: '',
        eventDay: '',
        todoTagId: '',
      }),
      true,
    )
  })

  it('keeps a person who has the selected to-do tag and hides one who does not', () => {
    const withTag = candidate({ followUpTagIds: ['tag_waiting', 'tag_action'] })
    const withoutTag = candidate({ followUpTagIds: ['tag_waiting'] })
    const emptyTags = candidate({ followUpTagIds: [] })

    assert.equal(
      workerMatchesWorkersFilter(withTag, { todoTagId: 'tag_action' }),
      true,
    )
    assert.equal(
      workerMatchesWorkersFilter(withoutTag, { todoTagId: 'tag_action' }),
      false,
    )
    assert.equal(
      workerMatchesWorkersFilter(emptyTags, { todoTagId: 'tag_action' }),
      false,
    )
  })

  it('keeps a person whose eventDate is the filter day and hides one on another day', () => {
    const onDay = candidate({
      events: [
        { kind: 'ridealong', eventDate: '2026-11-01' },
        { kind: 'testday', eventDate: '2026-12-04' },
      ],
    })
    const otherDay = candidate({
      events: [{ kind: 'testday', eventDate: '2026-12-05' }],
    })
    const noEvents = candidate({ events: [] })

    assert.equal(
      workerMatchesWorkersFilter(onDay, { eventDay: '2026-12-04' }),
      true,
    )
    assert.equal(
      workerMatchesWorkersFilter(otherDay, { eventDay: '2026-12-04' }),
      false,
    )
    assert.equal(
      workerMatchesWorkersFilter(noEvents, { eventDay: '2026-12-04' }),
      false,
    )
  })

  it('hides a person with no event of the selected kind', () => {
    const hasKind = candidate({
      events: [{ kind: 'trialday', eventDate: '2026-12-04' }],
    })
    const otherKind = candidate({
      events: [{ kind: 'testday', eventDate: '2026-12-04' }],
    })

    assert.equal(
      workerMatchesWorkersFilter(hasKind, { eventKind: 'trialday' }),
      true,
    )
    assert.equal(
      workerMatchesWorkersFilter(otherKind, { eventKind: 'trialday' }),
      false,
    )
  })

  it('keeps the status filter', () => {
    const recruiting = candidate({ statusId: 'status_recruiting' })
    assert.equal(
      workerMatchesWorkersFilter(recruiting, { statusId: 'status_recruiting' }),
      true,
    )
    assert.equal(
      workerMatchesWorkersFilter(recruiting, { statusId: 'status_active' }),
      false,
    )
  })
})

describe('onboarding workers list columns', () => {
  it('uses the subject of the mail log with the latest sentAt', () => {
    assert.equal(latestMailLogSubject([]), '')
    assert.equal(
      latestMailLogSubject([
        { subject: 'Older invite', sentAt: new Date('2026-01-01T10:00:00Z') },
        { subject: 'Latest confirm', sentAt: new Date('2026-06-15T12:00:00Z') },
        { subject: 'Mid reminder', sentAt: new Date('2026-03-01T09:00:00Z') },
      ]),
      'Latest confirm',
    )
  })

  it('uses the latest note body and builds the event stack', () => {
    assert.equal(latestNoteBody([]), '')
    assert.equal(
      latestNoteBody([
        { body: 'First', createdAt: new Date('2026-01-01T10:00:00Z') },
        { body: 'Newest', createdAt: new Date('2026-06-15T12:00:00Z') },
      ]),
      'Newest',
    )

    assert.deepEqual(
      eventStackForWorker([
        { kind: 'testday', eventDate: '2026-12-05' },
        { kind: 'ridealong', eventDate: '2026-12-04' },
      ]),
      [
        { kind: 'ridealong', eventDate: '2026-12-04' },
        { kind: 'testday', eventDate: '2026-12-05' },
      ],
    )
  })
})
