import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  keepStaffSetDateFields,
  mapRequestedDatesToSubmissionPayload,
  planStaffRequestedDatesWrite,
} from './event-dates'

describe('mapRequestedDatesToSubmissionPayload', () => {
  it('puts a staff-set date under the matching date field name', () => {
    const got = mapRequestedDatesToSubmissionPayload({
      formDefinitionId: 'form-ridealong-dates',
      dateFieldNames: ['preferred_date_1', 'preferred_date_2'],
      requestedDates: ['2026-04-01', '2026-04-08'],
    })
    assert.equal(got.ok, true)
    if (!got.ok) return
    assert.equal(got.definitionId, 'form-ridealong-dates')
    assert.deepEqual(got.payload, {
      preferred_date_1: '2026-04-01',
      preferred_date_2: '2026-04-08',
    })
  })

  it('omits blank date keys from the payload', () => {
    const got = mapRequestedDatesToSubmissionPayload({
      formDefinitionId: 'form-ridealong-dates',
      dateFieldNames: ['preferred_date_1', 'preferred_date_2'],
      requestedDates: ['2026-04-01'],
    })
    assert.equal(got.ok, true)
    if (!got.ok) return
    assert.deepEqual(got.payload, { preferred_date_1: '2026-04-01' })
    assert.equal(Object.prototype.hasOwnProperty.call(got.payload, 'preferred_date_2'), false)
  })

  it('refuses extra dates beyond the date field name list', () => {
    const got = mapRequestedDatesToSubmissionPayload({
      formDefinitionId: 'form-ridealong-dates',
      dateFieldNames: ['preferred_date_1'],
      requestedDates: ['2026-04-01', '2026-04-08'],
    })
    assert.equal(got.ok, false)
    if (got.ok) return
    assert.match(got.error, /At most 1/)
  })

  it('refuses when there is no form definition', () => {
    const got = mapRequestedDatesToSubmissionPayload({
      formDefinitionId: '',
      dateFieldNames: ['preferred_date_1'],
      requestedDates: ['2026-04-01'],
    })
    assert.equal(got.ok, false)
    if (got.ok) return
    assert.match(got.error, /no Forms definition/)
  })

  it('refuses when there are no date field names', () => {
    const got = mapRequestedDatesToSubmissionPayload({
      formDefinitionId: 'form-ridealong-dates',
      dateFieldNames: [],
      requestedDates: ['2026-04-01'],
    })
    assert.equal(got.ok, false)
    if (got.ok) return
    assert.match(got.error, /no date field names/)
  })
})

describe('keepStaffSetDateFields', () => {
  it('leaves a staff-set date in the payload sent to the door on empty resubmit', () => {
    const kept = keepStaffSetDateFields({
      dateFieldNames: ['preferred_date_1', 'preferred_date_2'],
      current: {
        preferred_date_1: '2026-04-01',
        preferred_date_2: '2026-04-08',
        note: 'applicant note',
      },
      incoming: {
        preferred_date_1: '',
        preferred_date_2: undefined,
        note: 'resubmit',
      },
    })

    assert.equal(kept.preferred_date_1, '2026-04-01')
    assert.equal(kept.preferred_date_2, '2026-04-08')
    assert.equal(kept.note, 'resubmit')
  })

  it('overwrites a staff date when the incoming value is non-blank', () => {
    const kept = keepStaffSetDateFields({
      dateFieldNames: ['preferred_date_1'],
      current: { preferred_date_1: '2026-04-01' },
      incoming: { preferred_date_1: '2026-05-01' },
    })
    assert.equal(kept.preferred_date_1, '2026-05-01')
  })

  it('fills kept dates on a newer empty submission so the new row does not hide them', () => {
    const forCreate = keepStaffSetDateFields({
      dateFieldNames: ['preferred_date_1'],
      current: { preferred_date_1: '2026-04-01', other: 'x' },
      incoming: { note: 'empty resubmit' },
    })
    assert.equal(forCreate.preferred_date_1, '2026-04-01')
    assert.equal(forCreate.note, 'empty resubmit')
    assert.equal(Object.prototype.hasOwnProperty.call(forCreate, 'other'), false)
  })
})

describe('planStaffRequestedDatesWrite', () => {
  it('plans a Forms payload with staff dates and does not include outcome or depot keys', () => {
    const plan = planStaffRequestedDatesWrite({
      formDefinitionId: 'form-ridealong-dates',
      dateFieldNames: ['preferred_date_1'],
      requestedDates: ['2026-04-01'],
      currentPayload: null,
    })
    assert.equal(plan.ok, true)
    if (!plan.ok || plan.skip) {
      assert.fail('expected a write plan')
      return
    }
    assert.deepEqual(plan.payload, { preferred_date_1: '2026-04-01' })
    assert.equal(Object.prototype.hasOwnProperty.call(plan.payload, 'outcome'), false)
    assert.equal(Object.prototype.hasOwnProperty.call(plan.payload, 'eventDate'), false)
    assert.equal(Object.prototype.hasOwnProperty.call(plan.payload, 'location'), false)
    assert.equal(Object.prototype.hasOwnProperty.call(plan.payload, 'courierName'), false)
  })

  it('skips the Forms write when staff sent no requested dates', () => {
    const plan = planStaffRequestedDatesWrite({
      formDefinitionId: 'form-ridealong-dates',
      dateFieldNames: ['preferred_date_1'],
      requestedDates: [],
      currentPayload: { preferred_date_1: '2026-04-01' },
    })
    assert.equal(plan.ok, true)
    if (!plan.ok) return
    assert.equal(plan.skip, true)
  })

  it('refuses the write when there is no form definition and dates are present', () => {
    const plan = planStaffRequestedDatesWrite({
      formDefinitionId: '',
      dateFieldNames: ['preferred_date_1'],
      requestedDates: ['2026-04-01'],
    })
    assert.equal(plan.ok, false)
    if (plan.ok) return
    assert.match(plan.error, /no Forms definition/)
  })

  it('skips the Forms write when there is no form definition and no dates', () => {
    const plan = planStaffRequestedDatesWrite({
      formDefinitionId: '',
      dateFieldNames: [],
      requestedDates: [],
    })
    assert.equal(plan.ok, true)
    if (!plan.ok) return
    assert.equal(plan.skip, true)
  })
})
