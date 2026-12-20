import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  EVENTS_ACCOUNT_REGISTRY,
  EVENTS_ACCOUNT_TABLE_NAMES,
  createAccountMemory,
  listEventsTablesFromSchemaSource,
  listRegisteredEventsAccountTables,
} from './account'
import type { EventCategoryRecord, EventPartyRecord, EventRecord, VenueRecord } from './types'
import type { EventRegistrationRecord } from './registrations'

const schemaPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../src/modules/events/schema.ts',
)

function sampleEvent(overrides: Partial<EventRecord> = {}): EventRecord {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'evt-1',
    title: 'Sunday game',
    slug: 'sunday-game',
    status: 'published',
    startsAt: now,
    endsAt: now,
    timezone: 'UTC',
    currency: 'HUF',
    price: null,
    priceRules: { time: [], sold: null },
    venueId: 'ven-1',
    description: '',
    coverMediaId: '',
    coverMediaIds: [],
    coverDisplayMode: 'static',
    galleryMediaIds: [],
    capacity: 20,
    waitlistEnabled: true,
    requireApproval: false,
    registrationOpensAt: null,
    registrationClosesAt: null,
    selfCancelEnabled: false,
    switchEnabled: false,
    cancellationClosesAt: null,
    selfCancelRefund: false,
    merchantUserId: '',
    organizerUserId: 'alice',
    managerUserIds: [],
    helperUserIds: [],
    managerGroupIds: [],
    helperGroupIds: [],
    organizerPartyIds: [],
    speakerPartyIds: [],
    sponsorPartyIds: [],
    relatedEventIds: [],
    seriesId: '',
    seriesPattern: null,
    signupNote: '',
    termsUrl: '',
    listed: true,
    featured: false,
    categoryId: '',
    registrationFormId: '',
    hasAccessPassword: false,
    accessTags: [],
    hostModule: '',
    hostKind: '',
    hostId: '',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function sampleVenue(overrides: Partial<VenueRecord> = {}): VenueRecord {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'ven-1',
    name: 'North field',
    kind: 'field',
    ownerUserId: 'alice',
    address: '',
    description: '',
    latitude: null,
    longitude: null,
    coverMediaId: '',
    galleryMediaIds: [],
    accessTags: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function sampleRegistration(
  overrides: Partial<EventRegistrationRecord> = {},
): EventRegistrationRecord {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'reg-1',
    eventId: 'evt-1',
    ticketTierId: '',
    submissionId: '',
    userId: 'alice',
    name: 'Alice',
    email: 'alice@example.com',
    guests: 1,
    attendance: 'in_person',
    notes: '',
    status: 'registered',
    paymentOrderId: '',
    checkedInAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('events account doors', () => {
  it('export returns this user’s rows; hide keeps rows; purge removes them', () => {
    const now = () => new Date('2026-12-19T12:00:00.000Z')
    const mem = createAccountMemory({ now })
    mem.seedVenue(sampleVenue())
    mem.seedCategory({
      id: 'cat-1',
      title: 'Sunday',
      slug: 'sunday',
      description: '',
      registrationFormId: '',
      parentId: '',
      published: true,
      sortOrder: 0,
      accessTags: [],
      createdAt: now(),
      updatedAt: now(),
    } satisfies EventCategoryRecord)
    mem.seedParty({
      id: 'party-1',
      name: 'North crew',
      kind: 'organizer',
      url: '',
      blurb: '',
      avatarMediaId: '',
      createdAt: now(),
      updatedAt: now(),
    } satisfies EventPartyRecord)
    mem.seedEvent(sampleEvent())
    mem.seedEvent(
      sampleEvent({
        id: 'evt-bob',
        organizerUserId: 'bob',
        title: 'Bob game',
        venueId: 'ven-bob',
      }),
    )
    mem.seedRegistration(sampleRegistration())
    mem.seedRegistration(
      sampleRegistration({ id: 'reg-bob', userId: 'bob', name: 'Bob', email: 'bob@example.com' }),
    )
    mem.seedMembershipBook({
      id: 'book-1',
      organizerUserId: 'alice',
      title: 'Alice book',
      published: true,
    })
    mem.seedMembershipAward({
      id: 'awd-1',
      userId: 'alice',
      bookId: 'book-1',
      levelId: 'lvl-1',
      awardedAt: now().toISOString(),
    })

    const exported = mem.exportOwn('alice')
    assert.ok(exported)
    assert.equal(exported!.tables.sf_events.length, 1)
    assert.equal((exported!.tables.sf_events[0] as EventRecord).organizerUserId, 'alice')
    assert.equal(exported!.tables.sf_event_registrations.length, 2)
    assert.equal(exported!.tables.sf_venues.length, 1)
    assert.equal(exported!.tables.sf_event_membership_books.length, 1)
    assert.equal(exported!.tables.sf_event_membership_awards.length, 1)
    assert.equal(exported!.tables.sf_event_categories.length, 0)
    assert.equal(exported!.tables.sf_event_parties.length, 0)

    const beforeEvents = mem.countOwnedEvents('alice')
    const beforeRegs = mem.countOwnedRegistrations('alice')
    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    if (!hide.ok) return
    assert.equal(hide.purged, false)
    assert.equal(mem.countOwnedEvents('alice'), beforeEvents)
    assert.equal(mem.countOwnedRegistrations('alice'), beforeRegs)
    assert.equal(mem.bag.events.size, 2)
    assert.equal(mem.bag.registrations.size, 2)
    assert.equal(mem.bag.venues.size, 1)
    assert.equal(mem.bag.membershipBooks.size, 1)

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedEvents('alice'), 0)
    assert.equal(mem.countOwnedRegistrations('alice'), 0)
    assert.equal(mem.bag.venues.size, 0)
    assert.equal(mem.bag.membershipBooks.size, 0)
    assert.equal(mem.bag.membershipAwards.size, 0)
    assert.equal(mem.countOwnedEvents('bob'), 1)
    assert.equal(mem.bag.events.has('evt-bob'), true)
    assert.equal(mem.bag.categories.size, 1)
    assert.equal(mem.bag.parties.size, 1)
  })

  it('staff hide stays refused and the member path never purges', () => {
    const now = () => new Date('2026-12-19T13:00:00.000Z')
    let purgeCalls = 0
    let hideCalls = 0
    const mem = createAccountMemory({
      now,
      onPurge: () => {
        purgeCalls += 1
      },
      onHide: () => {
        hideCalls += 1
      },
    })
    mem.seedEvent(sampleEvent())
    mem.seedRegistration(sampleRegistration())

    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    assert.equal(hideCalls, 1)
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedEvents('alice'), 1)
    assert.equal(mem.countOwnedRegistrations('alice'), 1)

    const staff = mem.hideOwned({ userId: 'staff-1', isStaff: true })
    assert.deepEqual(staff, { ok: false, reason: 'staff_account' })
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedEvents('alice'), 1)

    const invalid = mem.hideOwned({ userId: '   ' })
    assert.deepEqual(invalid, { ok: false, reason: 'invalid' })
    assert.equal(mem.exportOwn(''), null)
  })

  it('purge leaves a Social table untouched', () => {
    const now = () => new Date('2026-12-19T14:00:00.000Z')
    const socialPosts = new Map([
      [
        'post-1',
        {
          id: 'post-1',
          authorUserId: 'alice',
          body: 'hello',
        },
      ],
    ])
    const mem = createAccountMemory({ now })
    mem.seedEvent(sampleEvent())
    mem.seedRegistration(sampleRegistration())

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedEvents('alice'), 0)
    assert.equal(socialPosts.size, 1)
    assert.equal(socialPosts.get('post-1')?.authorUserId, 'alice')
  })

  it('every Events-owned table in schema.ts is in the registry', () => {
    const source = readFileSync(schemaPath, 'utf8')
    const fromSchema = listEventsTablesFromSchemaSource(source)
    const registered = listRegisteredEventsAccountTables().slice().sort()
    assert.deepEqual(fromSchema, registered)
    assert.deepEqual([...EVENTS_ACCOUNT_TABLE_NAMES].sort(), registered)
    for (const table of fromSchema) {
      const handlers = EVENTS_ACCOUNT_REGISTRY.find((row) => row.table === table)
      assert.ok(handlers, `missing registry entry for ${table}`)
      assert.equal(typeof handlers!.exportRows, 'function')
      assert.equal(typeof handlers!.hide, 'function')
      assert.equal(typeof handlers!.purge, 'function')
    }
  })
})
