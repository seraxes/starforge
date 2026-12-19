import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  decideViewerMayAssignStandingManagers,
  decideViewerMayCreateEvent,
  decideViewerMayEditEvent,
  organizerUserIdFromManagerUserIds,
  standingManagerIdsFromBackfill,
} from './edit-access'

const organizerEvent = {
  organizerUserId: 'org-1',
  standingManagerIds: ['mgr-1'],
}

describe('viewerMayEditEvent decide', () => {
  it('success: staff may edit any event, including staff-owned rows', () => {
    assert.equal(
      decideViewerMayEditEvent({
        isStaff: true,
        viewerUserId: 'staff-1',
        organizerUserId: '',
        standingManagerIds: [],
      }),
      true,
    )
    assert.equal(
      decideViewerMayEditEvent({
        isStaff: true,
        viewerUserId: 'staff-1',
        ...organizerEvent,
      }),
      true,
    )
  })

  it('failure: staff flag off does not grant a stranger', () => {
    assert.equal(
      decideViewerMayEditEvent({
        isStaff: false,
        viewerUserId: 'staff-1',
        organizerUserId: '',
        standingManagerIds: [],
      }),
      false,
    )
  })

  it('success: organizer may edit own event', () => {
    assert.equal(
      decideViewerMayEditEvent({
        isStaff: false,
        viewerUserId: 'org-1',
        ...organizerEvent,
      }),
      true,
    )
  })

  it('failure: organizer may not edit another organizer’s event', () => {
    assert.equal(
      decideViewerMayEditEvent({
        isStaff: false,
        viewerUserId: 'org-1',
        organizerUserId: 'org-2',
        standingManagerIds: ['mgr-1'],
      }),
      false,
    )
  })

  it('success: standing-team manager may edit without staff / admin.events', () => {
    assert.equal(
      decideViewerMayEditEvent({
        isStaff: false,
        viewerUserId: 'mgr-1',
        ...organizerEvent,
      }),
      true,
    )
  })

  it('failure: standing-team manager may not edit another organizer’s event', () => {
    assert.equal(
      decideViewerMayEditEvent({
        isStaff: false,
        viewerUserId: 'mgr-1',
        organizerUserId: 'org-2',
        standingManagerIds: ['mgr-2'],
      }),
      false,
    )
  })

  it('failure: per-event managerUserIds alone do not grant write', () => {
    assert.equal(
      decideViewerMayEditEvent({
        isStaff: false,
        viewerUserId: 'legacy-mgr',
        organizerUserId: 'org-1',
        standingManagerIds: [],
      }),
      false,
    )
  })

  it('failure: stranger is denied', () => {
    assert.equal(
      decideViewerMayEditEvent({
        isStaff: false,
        viewerUserId: 'stranger',
        ...organizerEvent,
      }),
      false,
    )
  })

  it('failure: anonymous viewer is denied', () => {
    assert.equal(
      decideViewerMayEditEvent({
        isStaff: false,
        viewerUserId: null,
        ...organizerEvent,
      }),
      false,
    )
  })
})

describe('viewerMayCreateEvent decide', () => {
  it('success: staff may create', () => {
    assert.equal(
      decideViewerMayCreateEvent({ isStaff: true, hasEventsManage: false }),
      true,
    )
  })

  it('success: events.manage may create', () => {
    assert.equal(
      decideViewerMayCreateEvent({ isStaff: false, hasEventsManage: true }),
      true,
    )
  })

  it('failure: standing-team manager without events.manage creates nothing', () => {
    assert.equal(
      decideViewerMayCreateEvent({ isStaff: false, hasEventsManage: false }),
      false,
    )
  })

  it('failure: stranger creates nothing', () => {
    assert.equal(
      decideViewerMayCreateEvent({ isStaff: false, hasEventsManage: false }),
      false,
    )
  })
})

describe('standing-team assign decide', () => {
  it('success: organizer with events.manage may assign managers', () => {
    assert.equal(
      decideViewerMayAssignStandingManagers({
        isStaff: false,
        viewerUserId: 'org-1',
        organizerUserId: 'org-1',
        hasEventsManage: true,
      }),
      true,
    )
  })

  it('failure: standing-team manager may not assign other managers', () => {
    assert.equal(
      decideViewerMayAssignStandingManagers({
        isStaff: false,
        viewerUserId: 'mgr-1',
        organizerUserId: 'org-1',
        hasEventsManage: false,
      }),
      false,
    )
  })
})

describe('organizer and standing-team backfill', () => {
  it('success: first managerUserIds entry becomes organizerUserId', () => {
    assert.equal(
      organizerUserIdFromManagerUserIds([' org-1 ', 'mgr-1']),
      'org-1',
    )
  })

  it('failure: empty managerUserIds stays staff-owned', () => {
    assert.equal(organizerUserIdFromManagerUserIds([]), '')
    assert.equal(organizerUserIdFromManagerUserIds(['', '  ']), '')
  })

  it('success: managerUserIds copy onto the standing team when organizer is set', () => {
    assert.deepEqual(
      standingManagerIdsFromBackfill('org-1', ['org-1', 'mgr-1', 'mgr-1']),
      ['org-1', 'mgr-1'],
    )
  })

  it('failure: staff-owned rows do not create standing-team rows', () => {
    assert.deepEqual(standingManagerIdsFromBackfill('', ['mgr-1']), [])
  })
})
