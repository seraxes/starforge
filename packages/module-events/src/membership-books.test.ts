import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  applyMembershipBookDiscount,
  bestMembershipBookDiscount,
  countBuyerProgressForOrganizer,
  currentMembershipLevel,
  decideViewerMayAwardMembershipLevel,
  decideViewerMayCreateMembershipBook,
  decideViewerMayEditMembershipBook,
  earnedBadgesFromAwards,
  membershipLevelFromForm,
  membershipRuleFromForm,
  planMembershipAwards,
  registrationCountsAsAttendance,
  type MembershipAwardRecord,
  type MembershipBookRecord,
  type MembershipLevelRecord,
  type MembershipRuleRecord,
} from './membership-books'
import { quoteTierMajor } from './price-rules'
import {
  PUBLIC_EVENTS_BOOKS_PATH,
  publicEventsBookEditPath,
} from './public-manage'

const root = path.dirname(fileURLToPath(import.meta.url))

function readSrc(rel: string): string {
  return readFileSync(path.join(root, rel), 'utf8')
}

const orgBook: MembershipBookRecord = {
  id: 'book-1',
  organizerUserId: 'org-1',
  title: 'Field loyalty',
  published: true,
}

const strangerBook: MembershipBookRecord = {
  id: 'book-2',
  organizerUserId: 'org-2',
  title: 'Other loyalty',
  published: true,
}

const unpublishedBook: MembershipBookRecord = {
  ...orgBook,
  id: 'book-draft',
  published: false,
}

function rule(
  partial: Partial<MembershipRuleRecord> & Pick<MembershipRuleRecord, 'id' | 'kind'>,
): MembershipRuleRecord {
  return {
    bookId: 'book-1',
    scopeIds: [],
    mode: 'amount',
    value: 0,
    bands: [],
    ...partial,
  }
}

const publishedRules: MembershipRuleRecord[] = [
  rule({ id: 'r-all-amount', kind: 'all', mode: 'amount', value: 500 }),
  rule({ id: 'r-all-percent', kind: 'all', mode: 'percent', value: 10 }),
  rule({
    id: 'r-cat',
    kind: 'categories',
    scopeIds: ['cat-night'],
    mode: 'amount',
    value: 800,
  }),
  rule({
    id: 'r-field',
    kind: 'fields',
    scopeIds: ['venue-field'],
    mode: 'percent',
    value: 15,
  }),
  rule({
    id: 'r-avenue',
    kind: 'avenues',
    scopeIds: ['venue-avenue'],
    mode: 'amount',
    value: 300,
  }),
  rule({
    id: 'r-games',
    kind: 'game_count',
    bands: [
      { threshold: 2, mode: 'amount', value: 200 },
      { threshold: 5, mode: 'percent', value: 20 },
    ],
  }),
  rule({
    id: 'r-visits',
    kind: 'avenue_visits',
    scopeIds: ['venue-avenue'],
    bands: [
      { threshold: 1, mode: 'amount', value: 100 },
      { threshold: 3, mode: 'percent', value: 25 },
    ],
  }),
]

const fieldEvent = {
  organizerUserId: 'org-1',
  categoryId: 'cat-day',
  venueId: 'venue-field',
  venueKind: 'field',
}

const avenueEvent = {
  organizerUserId: 'org-1',
  categoryId: 'cat-night',
  venueId: 'venue-avenue',
  venueKind: 'avenue',
}

describe('membership books', () => {
  it('success: organizer publishes a book with amount, percent, category, field, avenue, game-count, and avenue-visit rules', () => {
    assert.equal(
      decideViewerMayCreateMembershipBook({
        isStaff: false,
        hasEventsManage: true,
      }),
      true,
    )
    assert.equal(
      decideViewerMayEditMembershipBook({
        isStaff: false,
        viewerUserId: 'org-1',
        organizerUserId: 'org-1',
        hasEventsManage: true,
      }),
      true,
    )

    const amountForm = new FormData()
    amountForm.set('kind', 'all')
    amountForm.set('mode', 'amount')
    amountForm.set('value', '500')
    assert.deepEqual(membershipRuleFromForm(amountForm), {
      kind: 'all',
      scopeIds: [],
      mode: 'amount',
      value: 500,
      bands: [],
    })

    const percentForm = new FormData()
    percentForm.set('kind', 'all')
    percentForm.set('mode', 'percent')
    percentForm.set('value', '10')
    assert.equal('error' in membershipRuleFromForm(percentForm), false)

    const categoryForm = new FormData()
    categoryForm.set('kind', 'categories')
    categoryForm.append('scopeIds', 'cat-night')
    categoryForm.set('mode', 'amount')
    categoryForm.set('value', '800')
    assert.equal('error' in membershipRuleFromForm(categoryForm), false)

    const fieldForm = new FormData()
    fieldForm.set('kind', 'fields')
    fieldForm.append('scopeIds', 'venue-field')
    fieldForm.set('mode', 'percent')
    fieldForm.set('value', '15')
    assert.equal('error' in membershipRuleFromForm(fieldForm), false)

    const avenueForm = new FormData()
    avenueForm.set('kind', 'avenues')
    avenueForm.append('scopeIds', 'venue-avenue')
    avenueForm.set('mode', 'amount')
    avenueForm.set('value', '300')
    assert.equal('error' in membershipRuleFromForm(avenueForm), false)

    const gamesForm = new FormData()
    gamesForm.set('kind', 'game_count')
    gamesForm.set(
      'bandsJson',
      JSON.stringify([
        { threshold: 2, mode: 'amount', value: 200 },
        { threshold: 5, mode: 'percent', value: 20 },
      ]),
    )
    assert.equal('error' in membershipRuleFromForm(gamesForm), false)

    const visitsForm = new FormData()
    visitsForm.set('kind', 'avenue_visits')
    visitsForm.append('scopeIds', 'venue-avenue')
    visitsForm.set(
      'bandsJson',
      JSON.stringify([{ threshold: 3, mode: 'percent', value: 25 }]),
    )
    assert.equal('error' in membershipRuleFromForm(visitsForm), false)

    assert.equal(PUBLIC_EVENTS_BOOKS_PATH, '/account/events/books')
    assert.equal(publicEventsBookEditPath('book-1'), '/account/events/books/book-1')
  })

  it('success: checkout quote uses the best matching rule', () => {
    const progress = {
      games: 5,
      visitsByVenueId: { 'venue-avenue': 3 },
    }
    const priceInEffect = quoteTierMajor({
      price: 10000,
      priceModifier: 0,
      rules: {
        time: [],
        sold: { basis: 'count', threshold: 1, mode: 'amount', value: 0 },
      },
      sold: 1,
    })
    assert.equal(priceInEffect, 10000)

    const fieldBest = bestMembershipBookDiscount({
      books: [{ book: orgBook, rules: publishedRules }],
      event: fieldEvent,
      progress,
      priceInEffect,
    })
    assert.deepEqual(fieldBest, { mode: 'percent', value: 20 })
    assert.equal(
      quoteTierMajor({
        price: 10000,
        priceModifier: 0,
        bookDiscount: fieldBest,
      }),
      8000,
    )

    const avenueBest = bestMembershipBookDiscount({
      books: [{ book: orgBook, rules: publishedRules }],
      event: avenueEvent,
      progress,
      priceInEffect,
    })
    assert.deepEqual(avenueBest, { mode: 'percent', value: 25 })
    assert.equal(applyMembershipBookDiscount(10000, avenueBest), 7500)
    assert.equal(applyMembershipBookDiscount(400, { mode: 'amount', value: 900 }), 0)

    const afterMemberAndSold = quoteTierMajor({
      price: 10000,
      memberPrice: 8000,
      hasMemberEntitlement: true,
      priceModifier: 0,
      bookDiscount: { mode: 'percent', value: 10 },
    })
    assert.equal(afterMemberAndSold, 7200)
  })

  it('success: a game is a checked-in registration; cancelled, no-show, and no check-in do not count', () => {
    assert.equal(
      registrationCountsAsAttendance({
        status: 'registered',
        checkedInAt: '2026-12-01T12:00:00.000Z',
      }),
      true,
    )
    assert.equal(
      registrationCountsAsAttendance({
        status: 'registered',
        checkedInAt: null,
      }),
      false,
    )
    assert.equal(
      registrationCountsAsAttendance({
        status: 'cancelled',
        checkedInAt: '2026-12-01T12:00:00.000Z',
      }),
      false,
    )
    assert.equal(
      registrationCountsAsAttendance({
        status: 'no_show',
        checkedInAt: '2026-12-01T12:00:00.000Z',
      }),
      false,
    )

    const progress = countBuyerProgressForOrganizer(
      [
        {
          userId: 'member-1',
          status: 'registered',
          checkedInAt: '2026-12-01T12:00:00.000Z',
          organizerUserId: 'org-1',
          categoryId: 'cat-night',
          venueId: 'venue-avenue',
          venueKind: 'avenue',
        },
        {
          userId: 'member-1',
          status: 'registered',
          checkedInAt: null,
          organizerUserId: 'org-1',
          categoryId: 'cat-night',
          venueId: 'venue-avenue',
          venueKind: 'avenue',
        },
        {
          userId: 'member-1',
          status: 'cancelled',
          checkedInAt: '2026-12-02T12:00:00.000Z',
          organizerUserId: 'org-1',
          categoryId: 'cat-day',
          venueId: 'venue-field',
          venueKind: 'field',
        },
      ],
      { userId: 'member-1', organizerUserId: 'org-1' },
    )
    assert.equal(progress.games, 1)
    assert.equal(progress.visitsByVenueId['venue-avenue'], 1)
  })

  it('failure: a stranger’s book does not change another organizer’s price', () => {
    const discount = bestMembershipBookDiscount({
      books: [
        {
          book: strangerBook,
          rules: [
            rule({
              id: 'r-stranger',
              bookId: 'book-2',
              kind: 'all',
              mode: 'percent',
              value: 50,
            }),
          ],
        },
      ],
      event: fieldEvent,
      progress: { games: 9, visitsByVenueId: {} },
      priceInEffect: 10000,
    })
    assert.equal(discount, null)
    assert.equal(
      quoteTierMajor({
        price: 10000,
        priceModifier: 0,
        bookDiscount: discount,
      }),
      10000,
    )
  })

  it('failure: unpublished book does not discount', () => {
    const discount = bestMembershipBookDiscount({
      books: [{ book: unpublishedBook, rules: publishedRules }],
      event: fieldEvent,
      progress: { games: 5, visitsByVenueId: {} },
      priceInEffect: 10000,
    })
    assert.equal(discount, null)
  })

  it('failure: manager does not edit book rules; coupons stay out of quoteTierMajor', () => {
    assert.equal(
      decideViewerMayCreateMembershipBook({
        isStaff: false,
        hasEventsManage: false,
      }),
      false,
    )
    assert.equal(
      decideViewerMayEditMembershipBook({
        isStaff: false,
        viewerUserId: 'mgr-1',
        organizerUserId: 'org-1',
        hasEventsManage: false,
      }),
      false,
    )

    const quote = readSrc('price-rules.ts')
    assert.match(quote, /bookDiscount/)
    assert.doesNotMatch(quote, /couponCode/)
    const bridge = readSrc('payment-bridge.ts')
    assert.match(bridge, /resolveBuyerBookDiscount/)
    assert.match(bridge, /couponCode/)
    assert.match(bridge, /quotedTierMajor/)

    const schema = readFileSync(
      path.join(root, '../../../src/modules/events/schema.ts'),
      'utf8',
    )
    assert.match(schema, /sf_event_membership_books/)
    assert.match(schema, /sf_event_membership_rules/)
    assert.match(schema, /sf_event_membership_awards/)
    assert.match(schema, /sf_event_membership_levels/)

    const migration = readFileSync(
      path.join(root, '../../../src/core/db/migrations/0118_event_membership_books.sql'),
      'utf8',
    )
    assert.match(migration, /sf_event_membership_books/)
    assert.match(migration, /sf_event_membership_rules/)

    const booksPage = readSrc('public/AccountEventsBooksPage.tsx')
    assert.doesNotMatch(booksPage, /requireAdminArea/)
    const editPage = readSrc('public/AccountEventsBooksEditPage.tsx')
    assert.match(editPage, /viewerMayEditMembershipBook/)
    assert.doesNotMatch(editPage, /requireAdminArea/)
    const desk = readSrc('public/EventRegistrantDesk.tsx')
    assert.match(desk, /Games/)
    assert.match(desk, /Visits/)
    const actions = readSrc('public-actions.ts')
    assert.match(actions, /createPublicMembershipBookAction/)
    assert.match(actions, /viewerMayEditMembershipBook/)
    assert.match(actions, /checkEventsWriteRateLimit/)
    assert.doesNotMatch(actions, /requireAdminArea/)

    const manifest = readFileSync(
      path.join(root, '../../../src/modules/events/manifest.ts'),
      'utf8',
    )
    assert.match(manifest, /path: 'account\/events\/books'/)
    assert.match(manifest, /path: 'account\/events\/books\/\[bookId\]'/)
  })
})

const bronze: MembershipLevelRecord = {
  id: 'level-bronze',
  bookId: 'book-1',
  threshold: 1,
  badgeTitle: 'Bronze',
  badgeMediaId: 'media-bronze',
}

const silver: MembershipLevelRecord = {
  id: 'level-silver',
  bookId: 'book-1',
  threshold: 3,
  badgeTitle: 'Silver',
  badgeMediaId: 'media-silver',
}

describe('membership level badges', () => {
  it('success: crossing a threshold writes one award and shows the badge', () => {
    const form = new FormData()
    form.set('threshold', '1')
    form.set('badgeTitle', 'Bronze')
    form.set('badgeMediaId', 'media-bronze')
    assert.deepEqual(membershipLevelFromForm(form), {
      threshold: 1,
      badgeTitle: 'Bronze',
      badgeMediaId: 'media-bronze',
    })

    const progress = countBuyerProgressForOrganizer(
      [
        {
          userId: 'member-1',
          status: 'registered',
          checkedInAt: '2026-12-01T12:00:00.000Z',
          organizerUserId: 'org-1',
          categoryId: 'cat-night',
          venueId: 'venue-field',
          venueKind: 'field',
        },
      ],
      { userId: 'member-1', organizerUserId: 'org-1' },
    )
    assert.equal(progress.games, 1)
    assert.equal(currentMembershipLevel([bronze, silver], progress.games)?.id, 'level-bronze')

    const planned = planMembershipAwards({
      userId: 'member-1',
      book: orgBook,
      levels: [bronze, silver],
      games: progress.games,
      existingLevelIds: [],
    })
    assert.deepEqual(planned, [
      { userId: 'member-1', bookId: 'book-1', levelId: 'level-bronze' },
    ])

    const awards: MembershipAwardRecord[] = [
      {
        id: 'award-1',
        userId: 'member-1',
        bookId: 'book-1',
        levelId: 'level-bronze',
        awardedAt: '2026-12-01T12:00:00.000Z',
      },
    ]
    assert.deepEqual(
      earnedBadgesFromAwards({
        levels: [bronze, silver],
        awards,
        bookId: 'book-1',
      }),
      [
        {
          bookId: 'book-1',
          levelId: 'level-bronze',
          badgeTitle: 'Bronze',
          badgeMediaId: 'media-bronze',
          threshold: 1,
        },
      ],
    )

    const booksPage = readSrc('public/AccountEventsBooksPage.tsx')
    assert.match(booksPage, /Badges/)
    assert.match(booksPage, /badgeMediaId/)
    assert.match(booksPage, /badgeTitle/)
    const desk = readSrc('public/EventRegistrantDesk.tsx')
    assert.match(desk, /Level/)
    assert.match(desk, /Badge/)
    assert.match(desk, /badgeMediaId/)
    const checkIn = readSrc('registrations.ts')
    assert.match(checkIn, /awardMembershipLevelsAfterCheckIn/)
    const store = readSrc('membership-books-store.ts')
    assert.match(store, /onConflictDoNothing/)
    assert.match(store, /planMembershipAwards/)
  })

  it('failure: a second check-in at the same level does not duplicate the award', () => {
    const first = planMembershipAwards({
      userId: 'member-1',
      book: orgBook,
      levels: [bronze, silver],
      games: 1,
      existingLevelIds: [],
    })
    assert.equal(first.length, 1)

    const second = planMembershipAwards({
      userId: 'member-1',
      book: orgBook,
      levels: [bronze, silver],
      games: 2,
      existingLevelIds: ['level-bronze'],
    })
    assert.deepEqual(second, [])
    assert.equal(currentMembershipLevel([bronze, silver], 2)?.id, 'level-bronze')
  })

  it('failure: manager cannot edit levels', () => {
    assert.equal(
      decideViewerMayEditMembershipBook({
        isStaff: false,
        viewerUserId: 'mgr-1',
        organizerUserId: 'org-1',
        hasEventsManage: false,
      }),
      false,
    )
    const actions = readSrc('public-actions.ts')
    const createFn = actions.slice(
      actions.indexOf('export async function createPublicMembershipLevelAction'),
    )
    assert.match(createFn, /viewerMayEditMembershipBook/)
    assert.match(createFn, /You cannot edit levels on this book/)
    const deleteFn = actions.slice(
      actions.indexOf('export async function deletePublicMembershipLevelAction'),
    )
    assert.match(deleteFn, /viewerMayEditMembershipBook/)
    const editPage = readSrc('public/AccountEventsBooksEditPage.tsx')
    assert.match(editPage, /viewerMayEditMembershipBook/)
    const form = readSrc('public/PublicMembershipBookForm.tsx')
    assert.match(form, /MemberMediaPicker/)
    assert.match(form, /libraryOwnerUserId=\{organizerUserId\}/)
  })

  it('failure: stranger cannot award', () => {
    assert.equal(
      decideViewerMayAwardMembershipLevel({
        isStaff: false,
        viewerUserId: 'stranger-1',
        organizerUserId: 'org-1',
        standingManagerIds: ['mgr-1'],
      }),
      false,
    )
    assert.equal(
      decideViewerMayAwardMembershipLevel({
        isStaff: false,
        viewerUserId: 'mgr-1',
        organizerUserId: 'org-1',
        standingManagerIds: ['mgr-1'],
      }),
      true,
    )
    const actions = readSrc('public-actions.ts')
    assert.doesNotMatch(actions, /awardPublicMembership/)
    assert.doesNotMatch(actions, /createPublicMembershipAward/)
    const unpublished = planMembershipAwards({
      userId: 'member-1',
      book: unpublishedBook,
      levels: [bronze],
      games: 4,
      existingLevelIds: [],
    })
    assert.deepEqual(unpublished, [])

    const schema = readFileSync(
      path.join(root, '../../../src/modules/events/schema.ts'),
      'utf8',
    )
    assert.match(schema, /sf_event_membership_levels/)
    assert.match(schema, /sf_event_membership_awards/)
    const migration = readFileSync(
      path.join(
        root,
        '../../../src/core/db/migrations/0119_event_membership_levels.sql',
      ),
      'utf8',
    )
    assert.match(migration, /sf_event_membership_levels/)
    assert.match(migration, /sf_event_membership_awards/)
    assert.match(migration, /sf_event_membership_awards_user_book_level_uidx/)
  })
})
