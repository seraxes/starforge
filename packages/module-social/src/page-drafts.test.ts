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
      { ownerUserId: 'alice', name: 'Brand', categoryId: 'brand' },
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
})
