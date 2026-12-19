import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { resolvePageUrlSegment } from './page-url'
import {
  createPageMemory,
  decideCreatePageDraft,
  decidePublishPage,
} from './pages'

const DRAFT_ID = 'b2c3d4e5-f6a7-4890-b123-456789abcdef'

describe('page drafts / publish (wizard slice 3)', () => {
  it('refuses an unverified email on draft create', () => {
    assert.deepEqual(
      decideCreatePageDraft(
        { ownerUserId: 'alice', name: 'Ops', categoryId: 'brand' },
        { emailVerified: false, allowPages: true, canCreate: true },
      ),
      { ok: false, reason: 'email_unverified' },
    )
  })

  it('rolls cap check and insert back together (draft stays empty at cap)', () => {
    let n = 0
    const mem = createPageMemory({
      now: () => new Date('2026-12-10T12:00:00.000Z'),
      newId: () => {
        n += 1
        // First id of each createDraft is the page id; second is the admin id.
        if (n % 2 === 1) {
          return `a1b2c3d4-e5f6-4789-a012-3456789abc${String(Math.floor(n / 2)).padStart(2, '0')}`
        }
        return `admin-${n}`
      },
    })

    for (let i = 0; i < 2; i += 1) {
      const made = mem.createDraft(
        { ownerUserId: 'alice', name: `Draft ${i}`, categoryId: 'brand' },
        { pageDraftsPerUser: 2 },
      )
      assert.equal(made.ok, true)
    }
    assert.equal(mem.listOwnDrafts('alice').length, 2)

    const refused = mem.createDraft(
      { ownerUserId: 'alice', name: 'Too many', categoryId: 'brand' },
      { pageDraftsPerUser: 2 },
    )
    assert.deepEqual(refused, { ok: false, reason: 'draft_cap' })
    assert.equal(mem.listOwnDrafts('alice').length, 2)
    assert.equal(mem.bag.admins.size, 2)
  })

  it('does not add a second ledger row on a second publish', () => {
    let n = 0
    const mem = createPageMemory({
      now: () => new Date('2026-12-10T12:00:00.000Z'),
      newId: () => {
        n += 1
        if (n === 1) return DRAFT_ID
        return `id-${n}`
      },
    })

    const made = mem.createDraft(
      {
        ownerUserId: 'alice',
        name: 'Brand',
        categoryId: 'brand',
        email: 'brand@example.test',
      },
      { pageDraftsPerUser: 5 },
    )
    assert.equal(made.ok, true)
    if (!made.ok) return

    const first = mem.publish(
      { pageId: made.page.id, actorUserId: 'alice' },
      { pagePublishesPer7Days: 3 },
    )
    assert.equal(first.ok, true)
    if (!first.ok) return
    assert.equal(first.page.status, 'active')
    assert.ok(first.publishEvent)
    assert.deepEqual(first.page.extensions.tabs, ['wall', 'about'])
    assert.equal(mem.bag.publishEvents.length, 1)

    const second = mem.publish(
      { pageId: made.page.id, actorUserId: 'alice' },
      { pagePublishesPer7Days: 3 },
    )
    assert.equal(second.ok, true)
    if (!second.ok) return
    assert.equal(second.alreadyPublished, true)
    assert.equal(second.publishEvent, undefined)
    assert.equal(mem.bag.publishEvents.length, 1)
  })

  it('404s a draft for a stranger via the page URL resolver', () => {
    const draft = {
      id: DRAFT_ID,
      status: 'draft',
      ownerUserId: 'alice',
      slug: DRAFT_ID,
    }
    const stranger = resolvePageUrlSegment(DRAFT_ID, {
      findPageById: (id) => (id === draft.id ? draft : null),
      findPageHandle: () => null,
      findActivePageHandle: () => null,
      viewerMayOpenDraft: (page) => page.ownerUserId === 'bob',
    })
    assert.deepEqual(stranger, { kind: 'not_found' })

    const owner = resolvePageUrlSegment(DRAFT_ID, {
      findPageById: (id) => (id === draft.id ? draft : null),
      findPageHandle: () => null,
      findActivePageHandle: () => null,
      viewerMayOpenDraft: (page) => page.ownerUserId === 'alice',
    })
    assert.deepEqual(owner, { kind: 'page', page: draft, via: 'id' })
  })

  it('refuses publish when the rolling 7-day ledger is at the cap', () => {
    const page = {
      id: DRAFT_ID,
      name: 'Brand',
      slug: DRAFT_ID,
      description: '',
      email: '',
      telephone: '',
      website: '',
      whatsapp: '',
      tiktok: '',
      instagram: '',
      coverMediaId: null,
      avatarMediaId: null,
      ownerUserId: 'alice',
      sitePageId: null,
      status: 'draft' as const,
      categoryId: 'brand',
      discoveryExempt: false,
      publishedAt: null,
      handleChangedAt: null,
      verifiedAt: null,
      extensions: {},
      createdAt: new Date('2026-12-10T12:00:00.000Z'),
      updatedAt: new Date('2026-12-10T12:00:00.000Z'),
    }
    assert.deepEqual(
      decidePublishPage(
        page,
        { pageId: page.id, actorUserId: 'alice' },
        { recentPublishCount: 3, pagePublishesPer7Days: 3 },
      ),
      { ok: false, reason: 'publish_cap' },
    )
  })

  it('success: a draft with a unique name and a valid email publishes', () => {
    let n = 0
    const mem = createPageMemory({
      now: () => new Date('2026-12-19T12:00:00.000Z'),
      newId: () => {
        n += 1
        if (n === 1) return DRAFT_ID
        return `id-${n}`
      },
    })
    const made = mem.createDraft(
      {
        ownerUserId: 'alice',
        name: 'Night Ops',
        categoryId: 'brand',
        email: 'crew@nightops.test',
        telephone: '+36 1 234 5678',
        website: 'https://nightops.test',
        instagram: '@nightops',
      },
      { pageDraftsPerUser: 5 },
    )
    assert.equal(made.ok, true)
    if (!made.ok) return
    assert.equal(made.page.email, 'crew@nightops.test')

    const published = mem.publish(
      { pageId: made.page.id, actorUserId: 'alice' },
      { pagePublishesPer7Days: 3 },
    )
    assert.equal(published.ok, true)
    if (!published.ok) return
    assert.equal(published.page.status, 'active')
    assert.equal(published.page.email, 'crew@nightops.test')
    assert.equal(published.page.instagram, '@nightops')
  })

  it('failure: missing name, taken name, email, category, and contact refuse', () => {
    let n = 0
    const mem = createPageMemory({
      now: () => new Date('2026-12-19T12:00:00.000Z'),
      newId: () => {
        n += 1
        return `draft-${n}`
      },
    })

    const first = mem.createDraft(
      {
        ownerUserId: 'alice',
        name: 'Night Ops',
        categoryId: 'brand',
        email: 'crew@nightops.test',
      },
      { pageDraftsPerUser: 5 },
    )
    assert.equal(first.ok, true)
    if (!first.ok) return

    const taken = mem.createDraft(
      { ownerUserId: 'bob', name: '  night ops  ', categoryId: 'team' },
      { pageDraftsPerUser: 5 },
    )
    assert.deepEqual(taken, { ok: false, reason: 'name_taken' })

    const unknown = mem.createDraft(
      { ownerUserId: 'alice', name: 'Arena', categoryId: 'arena' },
      { pageDraftsPerUser: 5 },
    )
    assert.deepEqual(unknown, { ok: false, reason: 'unknown_category' })

    const badPhone = mem.createDraft(
      {
        ownerUserId: 'alice',
        name: 'Phone Page',
        categoryId: 'brand',
        telephone: 'call me',
      },
      { pageDraftsPerUser: 5 },
    )
    assert.deepEqual(badPhone, { ok: false, reason: 'invalid_telephone' })

    const kept = mem.updateDraft({
      pageId: first.page.id,
      actorUserId: 'alice',
      name: 'NIGHT OPS',
    })
    assert.equal(kept.ok, true)

    const other = mem.createDraft(
      {
        ownerUserId: 'bob',
        name: 'West Ops',
        categoryId: 'team',
        email: 'west@example.test',
      },
      { pageDraftsPerUser: 5 },
    )
    assert.equal(other.ok, true)
    if (!other.ok) return
    assert.deepEqual(
      mem.updateDraft({
        pageId: first.page.id,
        actorUserId: 'alice',
        name: 'west ops',
      }),
      { ok: false, reason: 'name_taken' },
    )

    const noEmailDraft = mem.createDraft(
      { ownerUserId: 'carol', name: 'No Mail', categoryId: 'brand' },
      { pageDraftsPerUser: 5 },
    )
    assert.equal(noEmailDraft.ok, true)
    if (!noEmailDraft.ok) return
    assert.deepEqual(
      mem.publish(
        { pageId: noEmailDraft.page.id, actorUserId: 'carol' },
        { pagePublishesPer7Days: 3 },
      ),
      { ok: false, reason: 'email_required' },
    )

    const invalidEmail = mem.updateDraft({
      pageId: noEmailDraft.page.id,
      actorUserId: 'carol',
      email: 'bad-email',
    })
    assert.deepEqual(invalidEmail, { ok: false, reason: 'invalid_email' })

    const unnamed = mem.createDraft(
      {
        ownerUserId: 'dana',
        name: '',
        categoryId: 'brand',
        email: 'dana@example.test',
      },
      { pageDraftsPerUser: 5 },
    )
    assert.equal(unnamed.ok, true)
    if (!unnamed.ok) return
    assert.deepEqual(
      mem.publish(
        { pageId: unnamed.page.id, actorUserId: 'dana' },
        { pagePublishesPer7Days: 3 },
      ),
      { ok: false, reason: 'name_required' },
    )

    const noCategory = mem.createDraft(
      {
        ownerUserId: 'erin',
        name: 'No Category',
        email: 'erin@example.test',
      },
      { pageDraftsPerUser: 5 },
    )
    assert.equal(noCategory.ok, true)
    if (!noCategory.ok) return
    assert.deepEqual(
      mem.publish(
        { pageId: noCategory.page.id, actorUserId: 'erin' },
        { pagePublishesPer7Days: 3 },
      ),
      { ok: false, reason: 'unknown_category' },
    )

    assert.deepEqual(
      mem.updateDraft({
        pageId: noEmailDraft.page.id,
        actorUserId: 'carol',
        email: 'carol@example.test',
        website: 'javascript:alert(1)',
      }),
      { ok: false, reason: 'invalid_website' },
    )
    assert.deepEqual(
      mem.updateDraft({
        pageId: noEmailDraft.page.id,
        actorUserId: 'carol',
        tiktok: 'nightops',
      }),
      { ok: false, reason: 'invalid_tiktok' },
    )
    assert.deepEqual(
      mem.updateDraft({
        pageId: noEmailDraft.page.id,
        actorUserId: 'carol',
        instagram: 'night ops',
      }),
      { ok: false, reason: 'invalid_instagram' },
    )
    assert.deepEqual(
      mem.updateDraft({
        pageId: noEmailDraft.page.id,
        actorUserId: 'carol',
        whatsapp: 'not-a-phone',
      }),
      { ok: false, reason: 'invalid_whatsapp' },
    )

    assert.deepEqual(
      decidePublishPage(
        {
          ...noEmailDraft.page,
          name: 'Taken Live',
          email: 'carol@example.test',
        },
        { pageId: noEmailDraft.page.id, actorUserId: 'carol' },
        { nameTaken: true, recentPublishCount: 0, pagePublishesPer7Days: 3 },
      ),
      { ok: false, reason: 'name_taken' },
    )
  })
})
