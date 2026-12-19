import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  adminVenuesPath,
  publicEventsVenueEditPath,
  PUBLIC_EVENTS_VENUES_NEW_PATH,
  PUBLIC_EVENTS_VENUES_PATH,
  validatePublicBasicFields,
} from './public-manage'
import {
  decideDeleteVenue,
  decideViewerMayCreateOrganizerPlace,
  decideViewerMayManageVenue,
  decideViewerMayOpenVenuesDesk,
  filterEventPickerVenues,
  organizerPlaceCreateInput,
  venueAppearsInEventPicker,
} from './venue-access'

const root = path.dirname(fileURLToPath(import.meta.url))

function readSrc(rel: string): string {
  return readFileSync(path.join(root, rel), 'utf8')
}

const siteVenue = {
  id: 'venue-site',
  name: 'Town hall',
  kind: 'venue' as const,
  ownerUserId: '',
}
const orgField = {
  id: 'venue-field',
  name: 'North field',
  kind: 'field' as const,
  ownerUserId: 'org-1',
}
const orgAvenue = {
  id: 'venue-avenue',
  name: 'River avenue',
  kind: 'avenue' as const,
  ownerUserId: 'org-1',
}
const otherField = {
  id: 'venue-other',
  name: 'Other field',
  kind: 'field' as const,
  ownerUserId: 'org-2',
}

describe('organizer fields and avenues', () => {
  it('success: organizer adds a field and an avenue and binds one to an event', () => {
    assert.equal(
      decideViewerMayCreateOrganizerPlace({
        isStaff: false,
        hasEventsManage: true,
      }),
      true,
    )
    assert.deepEqual(
      organizerPlaceCreateInput({ viewerUserId: 'org-1', kind: 'field' }),
      { kind: 'field', ownerUserId: 'org-1' },
    )
    assert.deepEqual(
      organizerPlaceCreateInput({ viewerUserId: 'org-1', kind: 'avenue' }),
      { kind: 'avenue', ownerUserId: 'org-1' },
    )
    const picker = filterEventPickerVenues(
      [siteVenue, orgField, orgAvenue, otherField],
      'org-1',
    )
    assert.deepEqual(
      picker.map((venue) => venue.id),
      ['venue-site', 'venue-field', 'venue-avenue'],
    )
    const bound = validatePublicBasicFields({
      fields: {
        title: 'Night game',
        categoryId: 'cat-1',
        startsAt: '2026-12-20T18:00:00.000Z',
        endsAt: '',
        timezone: 'Europe/Budapest',
        venueId: 'venue-field',
        coverMediaId: '',
        description: '',
        capacity: '',
        price: '',
        registrationOpensAt: '',
        registrationClosesAt: '',
      },
      publishedCategoryIds: ['cat-1'],
      allowedVenueIds: picker.map((venue) => venue.id),
    })
    assert.equal('error' in bound, false)
    if ('error' in bound) return
    assert.equal(bound.fields.venueId, 'venue-field')
    assert.equal(PUBLIC_EVENTS_VENUES_PATH, '/account/events/venues')
    assert.equal(PUBLIC_EVENTS_VENUES_NEW_PATH, '/account/events/venues/new')
    assert.equal(
      publicEventsVenueEditPath('venue-field'),
      '/account/events/venues/venue-field',
    )
  })

  it('success: a manager editing that organizer’s event sees the same picker', () => {
    assert.equal(
      venueAppearsInEventPicker({
        ownerUserId: 'org-1',
        kind: 'field',
        organizerUserId: 'org-1',
      }),
      true,
    )
    const picker = filterEventPickerVenues(
      [siteVenue, orgField, orgAvenue, otherField],
      'org-1',
    )
    assert.equal(picker.some((venue) => venue.id === 'venue-field'), true)
    assert.equal(picker.some((venue) => venue.id === 'venue-other'), false)
  })

  it('failure: manager cannot edit the place', () => {
    assert.equal(
      decideViewerMayManageVenue({
        isStaff: false,
        viewerUserId: 'mgr-1',
        ownerUserId: 'org-1',
      }),
      false,
    )
    assert.equal(
      decideViewerMayCreateOrganizerPlace({
        isStaff: false,
        hasEventsManage: false,
      }),
      false,
    )
    assert.equal(
      decideViewerMayOpenVenuesDesk({
        isStaff: false,
        hasEventsManage: false,
      }),
      false,
    )
  })

  it('failure: delete refused while an event uses the place', () => {
    assert.deepEqual(decideDeleteVenue({ eventCount: 1 }), {
      error: 'This place is still used by an event.',
    })
    assert.deepEqual(decideDeleteVenue({ eventCount: 0 }), { ok: true })
    const store = readSrc('store.ts')
    assert.match(store, /countEventsUsingVenue/)
    assert.match(store, /decideDeleteVenue/)
  })

  it('failure: stranger refused', () => {
    assert.equal(
      decideViewerMayManageVenue({
        isStaff: false,
        viewerUserId: 'stranger',
        ownerUserId: 'org-1',
      }),
      false,
    )
    assert.equal(
      decideViewerMayCreateOrganizerPlace({
        isStaff: false,
        hasEventsManage: false,
      }),
      false,
    )
    assert.equal(
      decideViewerMayManageVenue({
        isStaff: false,
        viewerUserId: null,
        ownerUserId: 'org-1',
      }),
      false,
    )
    const bound = validatePublicBasicFields({
      fields: {
        title: 'Night game',
        categoryId: 'cat-1',
        startsAt: '2026-12-20T18:00:00.000Z',
        endsAt: '',
        timezone: 'UTC',
        venueId: 'venue-other',
        coverMediaId: '',
        description: '',
        capacity: '',
        price: '',
        registrationOpensAt: '',
        registrationClosesAt: '',
      },
      publishedCategoryIds: ['cat-1'],
      allowedVenueIds: ['venue-site', 'venue-field'],
    })
    assert.equal('error' in bound, true)
  })

  it('success: staff may manage any place and site venues stay readable', () => {
    assert.equal(
      decideViewerMayManageVenue({
        isStaff: true,
        viewerUserId: 'staff-1',
        ownerUserId: '',
      }),
      true,
    )
    assert.equal(
      venueAppearsInEventPicker({
        ownerUserId: '',
        kind: 'venue',
        organizerUserId: 'org-1',
      }),
      true,
    )
  })

  it('failure: public routes use the public session and skip requireAdminArea', () => {
    const actions = readSrc('public-actions.ts')
    assert.match(actions, /createPublicVenueAction/)
    assert.match(actions, /viewerMayManageVenue/)
    assert.doesNotMatch(actions, /requireAdminArea/)
    for (const file of [
      'public/AccountEventsVenuesPage.tsx',
      'public/AccountEventsVenuesNewPage.tsx',
      'public/AccountEventsVenuesEditPage.tsx',
      'public/PublicVenueForm.tsx',
      'public/venue-load.ts',
    ]) {
      const src = readSrc(file)
      assert.doesNotMatch(src, /requireAdminArea/)
    }
    const form = readSrc('public/PublicVenueForm.tsx')
    assert.match(form, /MemberMediaPicker|EventMemberCoverField/)
    assert.match(form, /VenueLocationMap/)
    assert.match(form, /@\/modules\/maps\/api/)
    assert.match(form, /name="latitude"/)
    assert.match(form, /name="longitude"/)
    assert.match(form, /publicEventsVenueEditPath/)
    const picker = readSrc('public/EventBasicForm.tsx')
    assert.match(picker, /Field or avenue/)
    assert.match(picker, /addPlaceHref/)
  })

  it('failure: staff venue Edit stays /admin/events/venues', () => {
    assert.equal(adminVenuesPath(), '/admin/events/venues')
    const admin = readSrc('admin/venues-manager.tsx')
    assert.match(admin, /name="kind"/)
    assert.match(admin, /name="ownerUserId"/)
    assert.doesNotMatch(admin, /account\/events\/venues/)
    const page = readSrc('admin/EventsVenuesPage.tsx')
    assert.match(page, /listVenues/)
    assert.doesNotMatch(page, /account\/events\/venues/)
    const manifest = readFileSync(
      path.join(root, '../../../src/modules/events/manifest.ts'),
      'utf8',
    )
    assert.match(manifest, /path: 'account\/events\/venues'/)
    assert.match(manifest, /path: 'account\/events\/venues\/new'/)
    assert.match(manifest, /path: 'account\/events\/venues\/\[venueId\]'/)
    assert.match(manifest, /href: '\/admin\/events\/venues'/)
  })
})
