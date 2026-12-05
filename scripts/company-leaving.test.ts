/**
 * Leaving — success and failure paths (no database).
 * Lives under scripts/ so Core does not statically import pack files.
 */

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { decideCompanyHomeAccess } from '../src/core/company-home/access.ts'
import {
  decideLeavingMoveAccess,
  planLeavingContract,
  planLeavingHeldItems,
  planMoveToInactive,
} from '../src/core/company-home/leaving-rules.ts'
import { loadLeavingSections } from '../src/core/company-home/load-leaving.ts'
import { openTicketsForRequester } from '../src/modules/support/ticket-rules.ts'

const viewer = {
  isAppAdmin: true,
  isRegistered: true,
  userId: 'staff_1',
  groupIds: [] as string[],
}

describe('Leaving access', () => {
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
    assert.equal(
      decideLeavingMoveAccess({ isAppAdmin: false, hasOnboardingEdit: false }),
      false,
    )
  })

  it('allows app admin or a pack view grant; move needs onboarding edit (success path)', () => {
    assert.equal(
      decideCompanyHomeAccess({
        isAppAdmin: false,
        packView: { 'admin.fleet': true },
      }),
      true,
    )
    assert.equal(
      decideLeavingMoveAccess({ isAppAdmin: true, hasOnboardingEdit: false }),
      true,
    )
    assert.equal(
      decideLeavingMoveAccess({ isAppAdmin: false, hasOnboardingEdit: true }),
      true,
    )
  })
})

describe('Leaving held items', () => {
  it('includes assigned and lost; hides in_stock (success path)', () => {
    const rows = planLeavingHeldItems(
      [
        { label: 'Phone', status: 'assigned', holderKind: 'user', holderId: 'drv_1' },
        { label: 'Keys', status: 'lost', holderKind: 'user', holderId: 'drv_1' },
        { label: 'Spare', status: 'in_stock', holderKind: '', holderId: '' },
        { label: 'Other', status: 'assigned', holderKind: 'user', holderId: 'drv_2' },
      ],
      { holderKind: 'user', holderId: 'drv_1' },
    )
    assert.deepEqual(rows, [
      { label: 'Phone', status: 'assigned' },
      { label: 'Keys', status: 'lost' },
    ])
  })
})

describe('Leaving open tickets', () => {
  it('hides a done ticket (success path)', () => {
    const open = openTicketsForRequester(
      [
        { id: '1', requesterUserId: 'drv_1', status: 'new', title: 'Fault' },
        { id: '2', requesterUserId: 'drv_1', status: 'done', title: 'Closed' },
        { id: '3', requesterUserId: 'drv_1', status: 'waiting', title: 'Delay' },
      ],
      'drv_1',
    )
    assert.deepEqual(
      open.map((row) => row.id),
      ['1', '3'],
    )
  })
})

describe('Leaving move to inactive', () => {
  it('plans only the inactive status id and keeps the other facts (success path)', () => {
    const planned = planMoveToInactive({
      facts: {
        statusId: 'st_active',
        driverCode: '1234',
        phone: '+361',
        stationId: 'dep_1',
        homeRunAllow: true,
        homeRunFreeKm: 12,
        trainer: false,
        clearquote: 'cq',
      },
      statuses: [
        { id: 'st_active', key: 'active' },
        { id: 'st_inactive', key: 'inactive' },
      ],
    })
    assert.equal(planned.ok, true)
    if (!planned.ok) return
    assert.equal(planned.inactiveStatusId, 'st_inactive')
    assert.deepEqual(planned.write, {
      statusId: 'st_inactive',
      driverCode: '1234',
      phone: '+361',
      stationId: 'dep_1',
      homeRunAllow: true,
      homeRunFreeKm: 12,
      trainer: false,
      clearquote: 'cq',
    })
  })

  it('hides the move when inactive is missing (failure path)', () => {
    const planned = planMoveToInactive({
      facts: {
        statusId: 'st_active',
        driverCode: '',
        phone: '',
        stationId: '',
        homeRunAllow: false,
        homeRunFreeKm: 0,
        trainer: false,
        clearquote: '',
      },
      statuses: [{ id: 'st_active', key: 'active' }],
    })
    assert.deepEqual(planned, { ok: false, reason: 'missing_inactive' })
  })
})

describe('Leaving contract', () => {
  it('picks the newest link status; empty means no contract (success path)', () => {
    assert.deepEqual(planLeavingContract([]), { kind: 'none' })
    assert.deepEqual(
      planLeavingContract([
        { status: 'sent', createdAt: new Date('2026-01-01T00:00:00.000Z') },
        { status: 'signed', createdAt: new Date('2026-06-01T00:00:00.000Z') },
      ]),
      { kind: 'status', status: 'signed' },
    )
  })
})

describe('Leaving door loader', () => {
  it('omits a disabled pack and still shows the others (success path)', async () => {
    const sections = await loadLeavingSections({
      userId: 'drv_1',
      viewer,
      loadDoor: async (id) => {
        if (id === 'resources-api') {
          return {
            listHeldBy: async () => ({ ok: false, reason: 'disabled' }),
          }
        }
        if (id === 'fleet-api') {
          return {
            listCarsForPerson: async () => {
              throw new Error('boom')
            },
          }
        }
        if (id === 'support-api') {
          return {
            listOpenTicketsForUser: async () => ({
              ok: true,
              value: [{ title: 'Fault', status: 'new', requesterUserId: 'drv_1' }],
            }),
          }
        }
        if (id === 'documents-api-server') {
          return null
        }
        if (id === 'onboarding-api-server') {
          return {
            getOnboardingIdentityFacts: async () => ({
              ok: true,
              value: {
                statusId: 'st_active',
                driverCode: '1234',
                phone: '',
                stationId: 'dep_1',
                homeRunAllow: false,
                homeRunFreeKm: 0,
                trainer: false,
                clearquote: '',
              },
            }),
            listOnboardingStatuses: async () => ({
              ok: true,
              value: [
                { id: 'st_active', key: 'active', displayLabel: 'Active', name: 'Active' },
                { id: 'st_inactive', key: 'inactive', displayLabel: 'Inactive', name: 'Inactive' },
              ],
            }),
          }
        }
        return null
      },
    })

    assert.equal(sections.heldItems, undefined)
    assert.equal(sections.vehicleAccess, undefined)
    assert.equal(sections.contract, undefined)
    assert.deepEqual(sections.openTickets, [{ title: 'Fault', status: 'new' }])
    assert.equal(sections.onboarding?.statusLabel, 'Active')
    assert.equal(sections.onboarding?.inactiveStatusId, 'st_inactive')
    assert.equal(sections.onboarding?.facts.driverCode, '1234')
    assert.equal(sections.onboarding?.facts.stationId, 'dep_1')
  })

  it('skips sections when user id is empty (failure path)', async () => {
    const sections = await loadLeavingSections({
      userId: '',
      viewer,
      loadDoor: async () => {
        throw new Error('should not load')
      },
    })
    assert.deepEqual(sections, {})
  })
})
