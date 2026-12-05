import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  buildPersonFormAnswerBlock,
  buildPersonFormFieldAnswers,
  isPersonFormFieldMissing,
  isPersonFormHistoryFieldName,
  personFormDefinitionIdIsBound,
} from './person-form-answers'

describe('personFormDefinitionIdIsBound', () => {
  it('is false for an empty definition id', () => {
    assert.equal(personFormDefinitionIdIsBound(''), false)
    assert.equal(personFormDefinitionIdIsBound('   '), false)
    assert.equal(personFormDefinitionIdIsBound(null), false)
    assert.equal(personFormDefinitionIdIsBound(undefined), false)
  })

  it('is true for a stored definition id', () => {
    assert.equal(personFormDefinitionIdIsBound('form_app'), true)
  })
})

describe('buildPersonFormFieldAnswers', () => {
  const fields = [
    { name: 'full_name', label: 'Full name', type: 'text' },
    { name: 'phone', label: 'Phone', type: 'tel' },
    { name: 'licence', label: 'Licence scan', type: 'file' },
  ]

  it('marks a present value as filled', () => {
    const rows = buildPersonFormFieldAnswers(fields, {
      full_name: 'Ada Lovelace',
      phone: '555-0100',
      licence: 'media-licence-1',
    })

    assert.equal(rows.length, 3)
    assert.equal(rows[0]?.state, 'filled')
    assert.equal(rows[0]?.value, 'Ada Lovelace')
    assert.equal(rows[1]?.state, 'filled')
    assert.equal(rows[1]?.value, '555-0100')
    assert.equal(rows[2]?.state, 'filled')
    assert.equal(rows[2]?.value, 'media-licence-1')
  })

  it('marks every field missing when the payload is empty', () => {
    const emptyObject = buildPersonFormFieldAnswers(fields, {})
    assert.deepEqual(
      emptyObject.map((row) => row.state),
      ['missing', 'missing', 'missing'],
    )
    assert.ok(emptyObject.every((row) => row.value === ''))

    const nullPayload = buildPersonFormFieldAnswers(fields, null)
    assert.deepEqual(
      nullPayload.map((row) => row.state),
      ['missing', 'missing', 'missing'],
    )
  })

  it('treats a missing key, null, or blank string as missing', () => {
    assert.equal(isPersonFormFieldMissing(undefined), true)
    assert.equal(isPersonFormFieldMissing(null), true)
    assert.equal(isPersonFormFieldMissing(''), true)
    assert.equal(isPersonFormFieldMissing('   '), true)
    assert.equal(isPersonFormFieldMissing('ok'), false)
    assert.equal(isPersonFormFieldMissing(0), false)
    assert.equal(isPersonFormFieldMissing(false), false)

    const rows = buildPersonFormFieldAnswers(fields, {
      full_name: null,
      phone: '   ',
    })
    assert.equal(rows[0]?.state, 'missing')
    assert.equal(rows[1]?.state, 'missing')
    assert.equal(rows[2]?.state, 'missing')
  })

  it('shows the Media id for a file field and skips history keys', () => {
    assert.equal(isPersonFormHistoryFieldName('licence__history'), true)
    assert.equal(isPersonFormHistoryFieldName('licence'), false)

    const rows = buildPersonFormFieldAnswers(
      [
        ...fields,
        { name: 'licence__history', label: 'History', type: 'text' },
      ],
      {
        licence: 'media-current',
        licence__history: ['media-old'],
        full_name: 'Ada',
        phone: '1',
      },
    )

    assert.equal(rows.length, 3)
    assert.ok(!rows.some((row) => row.name === 'licence__history'))
    const file = rows.find((row) => row.name === 'licence')
    assert.equal(file?.state, 'filled')
    assert.equal(file?.value, 'media-current')
  })
})

describe('buildPersonFormAnswerBlock', () => {
  const fields = [
    { name: 'full_name', label: 'Full name', type: 'text' },
    { name: 'licence', label: 'Licence', type: 'file' },
  ]

  it('returns no form when the status has no definition id', () => {
    const block = buildPersonFormAnswerBlock({
      source: 'status',
      sourceLabel: 'Recruiting',
      definitionId: '',
      definitionLoaded: true,
      fields,
      payload: { full_name: 'Ada' },
    })
    assert.equal(block, null)
  })

  it('skips the block when Forms failed to load the definition', () => {
    const block = buildPersonFormAnswerBlock({
      source: 'status',
      sourceLabel: 'Recruiting',
      definitionId: 'form_app',
      definitionLoaded: false,
      fields,
      payload: { full_name: 'Ada' },
    })
    assert.equal(block, null)
  })

  it('builds a status block with filled and missing fields', () => {
    const block = buildPersonFormAnswerBlock({
      source: 'status',
      sourceLabel: 'Recruiting',
      definitionId: 'form_app',
      definitionLabel: 'Application',
      definitionLoaded: true,
      fields,
      payload: { full_name: 'Ada', licence: 'media-1' },
    })

    assert.ok(block)
    assert.equal(block.source, 'status')
    assert.equal(block.definitionId, 'form_app')
    assert.equal(block.fields[0]?.state, 'filled')
    assert.equal(block.fields[0]?.value, 'Ada')
    assert.equal(block.fields[1]?.state, 'filled')
    assert.equal(block.fields[1]?.value, 'media-1')
  })

  it('builds an event-type block that shows missing on an empty payload', () => {
    const block = buildPersonFormAnswerBlock({
      source: 'event_type',
      sourceLabel: 'Ride-along',
      definitionId: 'form_ride',
      definitionLabel: 'Requested dates',
      definitionLoaded: true,
      fields,
      payload: {},
    })

    assert.ok(block)
    assert.equal(block.source, 'event_type')
    assert.deepEqual(
      block.fields.map((row) => row.state),
      ['missing', 'missing'],
    )
  })
})
