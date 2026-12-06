import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  bookableFromPhase,
  isBookable,
  listStationsWhileFleetAbsent,
  statusListLabel,
  statusesForCatalog,
  validateDriverCode,
  validateStatusFields,
  validateStatusReorderIds,
} from './status-rules'

describe('onboarding bookable', () => {
  it('is bookable when the status flag is on', () => {
    assert.equal(isBookable(true), true)
  })

  it('is not bookable when the flag is off', () => {
    assert.equal(isBookable(false), false)
  })

  it('phase active is bookable', () => {
    assert.equal(bookableFromPhase('active'), true)
    assert.equal(bookableFromPhase('recruiting'), false)
    assert.equal(bookableFromPhase('declined'), false)
    assert.equal(bookableFromPhase('inactive'), false)
    assert.equal(bookableFromPhase('banned'), false)

    const ok = validateStatusFields({
      name: 'Active driver',
      phase: 'active',
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.values.phase, 'active')
    assert.equal(ok.values.bookable, true)
  })
})

describe('onboarding status fields', () => {
  it('refuses an empty status name', () => {
    const blank = validateStatusFields({ name: '   ', phase: 'recruiting' })
    assert.equal(blank.ok, false)
    if (blank.ok) return
    assert.match(blank.error, /name/i)

    const missing = validateStatusFields({ phase: 'active' })
    assert.equal(missing.ok, false)
    if (missing.ok) return
    assert.match(missing.error, /name/i)
  })

  it('accepts a named status with optional form id', () => {
    const ok = validateStatusFields({
      name: 'Active',
      key: 'active',
      phase: 'active',
      displayLabel: 'Active driver',
      actionChip: 'Book',
      nextStepMessage: 'You can book tours.',
      formDefinitionId: 'form_app',
      sortOrder: 2,
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.values.name, 'Active')
    assert.equal(ok.values.phase, 'active')
    assert.equal(ok.values.bookable, true)
    assert.equal(ok.values.displayLabel, 'Active driver')
    assert.equal(ok.values.actionChip, 'Book')
    assert.equal(ok.values.nextStepMessage, 'You can book tours.')
    assert.equal(ok.values.formDefinitionId, 'form_app')
    assert.equal(ok.values.whoMayEdit, 'both')
  })

  it('stores who may edit on the status (default both)', () => {
    const driverOnly = validateStatusFields({
      name: 'Exam',
      whoMayEdit: 'driver',
    })
    assert.equal(driverOnly.ok, true)
    if (!driverOnly.ok) return
    assert.equal(driverOnly.values.whoMayEdit, 'driver')

    const blank = validateStatusFields({ name: 'Exam' })
    assert.equal(blank.ok, true)
    if (!blank.ok) return
    assert.equal(blank.values.whoMayEdit, 'both')
  })

  it('returns a new named status in the status list', () => {
    const created = validateStatusFields({
      name: 'Contact made',
      phase: 'recruiting',
      displayLabel: 'Contact made',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const list = statusesForCatalog([created.values])
    assert.equal(list.some((row) => row.name === 'Contact made'), true)
    assert.equal(statusListLabel(created.values), 'Contact made')
  })
})

describe('onboarding status reorder', () => {
  it('accepts a complete unique id list', () => {
    const ok = validateStatusReorderIds(['a', 'b', 'c'], ['c', 'a', 'b'])
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.deepEqual(ok.ids, ['a', 'b', 'c'])
  })

  it('refuses missing, partial, duplicate, or stale orders', () => {
    const empty = validateStatusReorderIds([], ['a'])
    assert.equal(empty.ok, false)
    if (empty.ok) return
    assert.match(empty.error, /missing/i)

    const partial = validateStatusReorderIds(['a'], ['a', 'b'])
    assert.equal(partial.ok, false)
    if (partial.ok) return
    assert.match(partial.error, /out of date/i)

    const dup = validateStatusReorderIds(['a', 'a'], ['a', 'b'])
    assert.equal(dup.ok, false)
    if (dup.ok) return
    assert.match(dup.error, /duplicate/i)

    const stale = validateStatusReorderIds(['a', 'x'], ['a', 'b'])
    assert.equal(stale.ok, false)
    if (stale.ok) return
    assert.match(stale.error, /out of date/i)
  })
})

describe('onboarding driver code', () => {
  it('keeps a 4–6 digit driver code', () => {
    assert.deepEqual(validateDriverCode('1234'), { ok: true, value: '1234' })
    assert.deepEqual(validateDriverCode('12345'), { ok: true, value: '12345' })
    assert.deepEqual(validateDriverCode('123456'), { ok: true, value: '123456' })
  })

  it('clears blank and whitespace to null', () => {
    assert.deepEqual(validateDriverCode(''), { ok: true, value: null })
    assert.deepEqual(validateDriverCode('  '), { ok: true, value: null })
  })

  it('refuses shorter, longer, or non-digit codes', () => {
    const short = validateDriverCode('123')
    assert.equal(short.ok, false)
    if (short.ok) return
    assert.match(short.error, /4–6 digits|4-6 digits/)

    const letters = validateDriverCode('abc123')
    assert.equal(letters.ok, false)
    if (letters.ok) return
    assert.match(letters.error, /4–6 digits|4-6 digits/)

    const mixed = validateDriverCode('AB12')
    assert.equal(mixed.ok, false)
    if (mixed.ok) return
    assert.match(mixed.error, /4–6 digits|4-6 digits/)

    const long = validateDriverCode('1234567')
    assert.equal(long.ok, false)
    if (long.ok) return
    assert.match(long.error, /4–6 digits|4-6 digits/)
  })
})

describe('onboarding stations while Fleet is absent', () => {
  it('returns an empty Fleet contribution (depot catalog is separate)', () => {
    assert.deepEqual(listStationsWhileFleetAbsent(), [])
  })
})
