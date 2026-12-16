import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  planDeleteKind,
  parseStatusLabels,
  validateKindFields,
} from './kind-rules'
import { planSupportKindSeed, SEEDED_SUPPORT_KINDS } from './kinds-seed'

const taken = SEEDED_SUPPORT_KINDS.map((row) => row.key)

describe('support kind catalog', () => {
  it('accepts a new kind with a label and a unique key (success path)', () => {
    const ok = validateKindFields(
      {
        label: 'Custom request',
        key: 'custom_request',
        whoMayOpen: 'staff',
        dueHours: 12,
      },
      undefined,
      taken,
    )
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.values.label, 'Custom request')
    assert.equal(ok.values.key, 'custom_request')
    assert.equal(ok.values.whoMayOpen, 'staff')
    assert.equal(ok.values.dueHours, 12)
    assert.equal(ok.values.statusLabels.new, 'New')
  })

  it('refuses an empty label (failure path)', () => {
    const refused = validateKindFields({ label: '   ', key: 'custom' }, undefined, taken)
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /label/i)
  })

  it('refuses an empty key (failure path)', () => {
    const blank = validateKindFields({ label: 'Custom', key: '   ' }, undefined, taken)
    assert.equal(blank.ok, false)
    if (blank.ok) return
    assert.match(blank.error, /key/i)

    // Non-slug characters alone also collapse to an empty key.
    const forced = validateKindFields(
      { label: 'Custom', key: '!!!' },
      undefined,
      taken,
    )
    assert.equal(forced.ok, false)
    if (forced.ok) return
    assert.match(forced.error, /key/i)
  })

  it('refuses a duplicate key (failure path)', () => {
    const refused = validateKindFields(
      { label: 'Another fault', key: 'vehicle_fault' },
      undefined,
      taken,
    )
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /already in use/i)
  })

  it('refuses who-may-open outside driver, staff, or both (failure path)', () => {
    const refused = validateKindFields(
      { label: 'Custom', key: 'custom_who', whoMayOpen: 'manager' },
      undefined,
      taken,
    )
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /driver, staff, or both/i)
  })

  it('refuses a negative due hour (failure path)', () => {
    const refused = validateKindFields(
      { label: 'Custom', key: 'custom_due', dueHours: -1 },
      undefined,
      taken,
    )
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /negative/i)
  })

  it('refuses a sixth status (failure path)', () => {
    const refused = parseStatusLabels({
      new: 'New',
      in_progress: 'In progress',
      waiting: 'Waiting',
      done: 'Done',
      rejected: 'Rejected',
      archived: 'Archived',
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /archived|Unknown status/i)
  })

  it('refuses delete when ticket count is above zero and allows delete at zero', () => {
    const refused = planDeleteKind({ ticketCount: 2 })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.equal(refused.kept, true)
    assert.match(refused.error, /ticket/i)

    const allowed = planDeleteKind({ ticketCount: 0 })
    assert.equal(allowed.ok, true)
  })

  it('seed planner inserts missing keys only and does not rewrite existing ones', () => {
    const first = planSupportKindSeed([])
    assert.equal(first.inserts.length, SEEDED_SUPPORT_KINDS.length)
    assert.equal(
      first.inserts.some((row) => row.key === 'delay_report'),
      true,
    )
    const delay = first.inserts.find((row) => row.key === 'delay_report')
    assert.equal(delay?.statusLabels.new, 'Submitted')
    assert.equal(delay?.statusLabels.in_progress, 'Forwarded')
    assert.equal(delay?.statusLabels.done, 'Accepted')
    assert.equal(delay?.dueHours, 24)

    const workwear = first.inserts.find((row) => row.key === 'workwear')
    assert.equal(workwear?.statusLabels.new, 'Requested')
    assert.equal(workwear?.statusLabels.in_progress, 'Ordered')
    assert.equal(workwear?.statusLabels.done, 'Handed over')

    const second = planSupportKindSeed(SEEDED_SUPPORT_KINDS.map((row) => row.key))
    assert.equal(second.inserts.length, 0)

    const partial = planSupportKindSeed(['vehicle_fault', 'damage'])
    assert.equal(partial.inserts.some((row) => row.key === 'vehicle_fault'), false)
    assert.equal(partial.inserts.some((row) => row.key === 'general'), true)
  })
})
