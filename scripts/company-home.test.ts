/**
 * Company home — success and failure paths (no database).
 * Lives under scripts/ so Core does not statically import pack files.
 */

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { decideCompanyHomeAccess } from '../src/core/company-home/access.ts'
import { loadCompanyHomeRows } from '../src/core/company-home/load-rows.ts'
import { decidePackHomeSummaryAccess } from '../src/core/company-home/pack-view.ts'
import { COMPANY_HOME_DOOR_IDS } from '../src/core/company-home/types.ts'
import { planOnboardingHomeSummary } from '../packages/module-onboarding/src/home-summary-rules.ts'
import { planFleetHomeSummary } from '../src/modules/fleet/home-summary-rules.ts'
import { planInspectionHomeSummary } from '../src/modules/inspection/home-summary-rules.ts'
import { planResourcesHomeSummary } from '../src/modules/resources/home-summary-rules.ts'
import { planHomeSummaryRows } from '../src/modules/support/shift-change-rules.ts'

const now = new Date('2026-12-05T12:00:00.000Z')

describe('Company home access', () => {
  it('refuses a member who is not staff (failure path)', () => {
    assert.equal(
      decideCompanyHomeAccess({
        isAppAdmin: false,
        packView: {
          'admin.onboarding': false,
          'admin.fleet': false,
          'admin.support': false,
          'admin.resources': false,
        },
      }),
      false,
    )
  })

  it('allows app admin or a pack view grant (success path)', () => {
    assert.equal(
      decideCompanyHomeAccess({ isAppAdmin: true, packView: {} }),
      true,
    )
    assert.equal(
      decideCompanyHomeAccess({
        isAppAdmin: false,
        packView: { 'admin.support': true },
      }),
      true,
    )
  })

  it('pack door access refuses a viewer without pack view (failure path)', () => {
    assert.equal(
      decidePackHomeSummaryAccess({ isAppAdmin: false, hasPackView: false }),
      false,
    )
    assert.equal(
      decidePackHomeSummaryAccess({ isAppAdmin: true, hasPackView: false }),
      true,
    )
  })
})

describe('Company home door loader', () => {
  const viewer = {
    isAppAdmin: true,
    isRegistered: true,
    userId: 'u1',
    groupIds: [] as string[],
  }

  it('loads inspection-api in the door id list (success path)', () => {
    assert.ok(COMPANY_HOME_DOOR_IDS.includes('inspection-api'))
  })

  it('skips a disabled pack and a thrown door without blanking others (success path)', async () => {
    const rows = await loadCompanyHomeRows({
      viewer,
      now,
      loadDoor: async (id) => {
        if (id === 'onboarding-api-server') {
          return {
            getHomeSummary: async () => ({ ok: false, reason: 'disabled' }),
          }
        }
        if (id === 'fleet-api') {
          return {
            getHomeSummary: async () => {
              throw new Error('boom')
            },
          }
        }
        if (id === 'support-api') {
          return {
            getHomeSummary: async () => ({
              ok: true,
              value: [
                {
                  key: 'support.new',
                  label: 'New tickets',
                  count: 2,
                  href: '/admin/support?status=new',
                  tone: 'default',
                },
              ],
            }),
          }
        }
        if (id === 'resources-api') {
          return null
        }
        if (id === 'inspection-api') {
          return {
            getHomeSummary: async () => ({ ok: false, reason: 'disabled' }),
          }
        }
        return null
      },
    })
    assert.equal(rows.length, 1)
    assert.equal(rows[0]?.key, 'support.new')
    assert.equal(rows[0]?.count, 2)
  })

  it('skips a missing getHomeSummary export (failure path)', async () => {
    const rows = await loadCompanyHomeRows({
      viewer,
      now,
      loadDoor: async () => ({}),
    })
    assert.deepEqual(rows, [])
  })
})

describe('Support home summary rows', () => {
  it('new ignores in_progress; overdue is warning (success path)', () => {
    const rows = planHomeSummaryRows(
      [
        {
          status: 'new',
          dueAt: new Date('2026-12-06T00:00:00.000Z'),
          assigneeUserId: 'staff_1',
        },
        {
          status: 'in_progress',
          dueAt: new Date('2026-12-04T00:00:00.000Z'),
          assigneeUserId: '',
        },
        {
          status: 'done',
          dueAt: new Date('2026-12-01T00:00:00.000Z'),
          assigneeUserId: '',
        },
      ],
      now,
    )
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]))
    assert.equal(byKey['support.new']?.count, 1)
    assert.equal(byKey['support.overdue']?.count, 1)
    assert.equal(byKey['support.overdue']?.tone, 'warning')
    assert.equal(byKey['support.unassigned']?.count, 1)
    assert.equal(byKey['support.new']?.tone, 'default')
  })
})

describe('Fleet home summary rows', () => {
  it('does not count a vehicle that already has an occupying shift tomorrow (success path)', () => {
    const rows = planFleetHomeSummary(
      {
        vehicles: [
          { id: 'v_free', status: 'available' },
          { id: 'v_taken', status: 'available' },
          { id: 'v_service', status: 'service' },
        ],
        shifts: [
          {
            vehicleId: 'v_taken',
            date: '2026-12-06',
            status: 'accepted',
          },
          {
            vehicleId: 'v_free',
            date: '2026-12-06',
            status: 'cancelled',
          },
        ],
        rentals: [
          { date: '2026-12-05' },
          { date: '2026-12-06' },
        ],
      },
      now,
    )
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]))
    assert.equal(byKey['fleet.unfilled_tomorrow']?.count, 1)
    assert.equal(byKey['fleet.in_service']?.count, 1)
    assert.equal(byKey['fleet.rentals_today']?.count, 1)
  })
})

describe('Resources home summary rows', () => {
  it('counts assigned items out and not in_stock; low stock is 0 (success path)', () => {
    const rows = planResourcesHomeSummary({
      items: [
        { status: 'assigned' },
        { status: 'assigned' },
        { status: 'in_stock' },
        { status: 'lost' },
      ],
    })
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]))
    assert.equal(byKey['resources.items_out']?.count, 2)
    assert.equal(byKey['resources.low_stock']?.count, 0)
  })
})

describe('Inspection home summary rows', () => {
  it('counts unfinished and failed; pass is not a row (success path)', () => {
    const rows = planInspectionHomeSummary([
      { result: 'incomplete' },
      { result: 'fail' },
      { result: 'pass' },
    ])
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]))
    assert.equal(byKey['inspection.unfinished']?.count, 1)
    assert.equal(byKey['inspection.unfinished']?.tone, 'warning')
    assert.equal(byKey['inspection.failed']?.count, 1)
    assert.equal(byKey['inspection.failed']?.tone, 'warning')
    assert.equal(rows.length, 2)
  })
})

describe('Onboarding home summary rows', () => {
  it('counts recruiting applicants, todo follow-ups, and open events in 48h (success path)', () => {
    const rows = planOnboardingHomeSummary(
      {
        statuses: [
          { id: 'st_rec', phase: 'recruiting' },
          { id: 'st_act', phase: 'active' },
        ],
        identityFacts: [
          { statusId: 'st_rec' },
          { statusId: 'st_rec' },
          { statusId: 'st_act' },
        ],
        tags: [
          { id: 'tag_todo', todo: true },
          { id: 'tag_note', todo: false },
        ],
        followUps: [
          { tags: ['tag_todo'] },
          { tags: ['tag_note'] },
          { tags: ['tag_todo', 'tag_note'] },
        ],
        events: [
          { eventDate: '2026-12-06', outcome: '' },
          { eventDate: '2026-12-06', outcome: 'passed' },
          { eventDate: '2026-12-10', outcome: '' },
        ],
      },
      now,
    )
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]))
    assert.equal(byKey['onboarding.new_applicants']?.count, 2)
    assert.equal(byKey['onboarding.open_todos']?.count, 2)
    assert.equal(byKey['onboarding.events_48h']?.count, 1)
  })
})
