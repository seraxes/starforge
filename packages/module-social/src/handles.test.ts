import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  countRecentPagePublishEvents,
  evaluateHandleAvailability,
  isPageIdShape,
  normalizeSocialHandle,
  pagePassesDiscoveryGate,
  pageVisibleOnDirectory,
  shouldBackfillPageHandle,
  transliterateSocialHandleInput,
} from './handles'
import { resolvePageUrlSegment } from './page-url'
import type { PageUrlHandleLookup, PageUrlPageLookup } from './page-url'

const SAMPLE_UUID = 'a1b2c3d4-e5f6-4789-a012-3456789abcde'

describe('social handles', () => {
  it('marks id-shaped values invalid', () => {
    assert.equal(isPageIdShape(SAMPLE_UUID), true)
    assert.deepEqual(normalizeSocialHandle(SAMPLE_UUID), {
      ok: false,
      availability: 'invalid',
    })
    assert.equal(
      evaluateHandleAvailability(SAMPLE_UUID).availability,
      'invalid',
    )
  })

  it('transliterates Hungarian letters and accepts the result', () => {
    assert.equal(transliterateSocialHandleInput('Árvíztűrő'), 'arvizturo')
    assert.deepEqual(normalizeSocialHandle('Árvíztűrő-Tükör'), {
      ok: true,
      handle: 'arvizturo-tukor',
    })
  })

  it('treats reserved feed words as reserved', () => {
    assert.equal(
      evaluateHandleAvailability('pages').availability,
      'reserved',
    )
    assert.equal(evaluateHandleAvailability('p').availability, 'reserved')
  })

  it('treats retired holds as reserved (never available again)', () => {
    assert.deepEqual(
      evaluateHandleAvailability('night-ops', {
        existing: { status: 'retired', entityId: 'page-old' },
      }),
      { availability: 'reserved', handle: 'night-ops' },
    )
  })

  it('treats rejected holds as available (cancelled / rejected release the value)', () => {
    assert.deepEqual(
      evaluateHandleAvailability('night-ops', {
        existing: { status: 'rejected', entityId: 'page-old' },
      }),
      { availability: 'available', handle: 'night-ops' },
    )
  })

  it('treats pending/active on another entity as taken', () => {
    assert.equal(
      evaluateHandleAvailability('night-ops', {
        existing: { status: 'active', entityId: 'page-a' },
        forEntityId: 'page-b',
      }).availability,
      'taken',
    )
    assert.equal(
      evaluateHandleAvailability('night-ops', {
        existing: { status: 'pending', entityId: 'page-a' },
      }).availability,
      'taken',
    )
  })

  it('allows the same entity to re-check its own active hold', () => {
    assert.deepEqual(
      evaluateHandleAvailability('night-ops', {
        existing: { status: 'active', entityId: 'page-a' },
        forEntityId: 'page-a',
      }),
      { availability: 'available', handle: 'night-ops' },
    )
  })

  it('skips empty and id-shaped slugs on backfill', () => {
    assert.equal(shouldBackfillPageHandle('', SAMPLE_UUID), false)
    assert.equal(shouldBackfillPageHandle(SAMPLE_UUID, SAMPLE_UUID), false)
    assert.equal(shouldBackfillPageHandle('night-ops', SAMPLE_UUID), true)
  })

  it('grandfathers discoveryExempt pages and requires avatar+description otherwise', () => {
    assert.equal(
      pagePassesDiscoveryGate({
        status: 'active',
        discoveryExempt: true,
        avatarMediaId: null,
        description: '',
      }),
      true,
    )
    assert.equal(
      pagePassesDiscoveryGate({
        status: 'active',
        discoveryExempt: false,
        avatarMediaId: null,
        description: 'hello',
      }),
      false,
    )
    assert.equal(
      pagePassesDiscoveryGate({
        status: 'active',
        discoveryExempt: false,
        avatarMediaId: 'media-1',
        description: 'hello',
      }),
      true,
    )
    assert.equal(
      pagePassesDiscoveryGate({
        status: 'draft',
        discoveryExempt: false,
        avatarMediaId: 'media-1',
        description: 'hello',
      }),
      false,
    )
    // Drafts stay out even when grandfathered.
    assert.equal(
      pagePassesDiscoveryGate({
        status: 'draft',
        discoveryExempt: true,
        avatarMediaId: 'media-1',
        description: 'hello',
      }),
      false,
    )
  })

  it('shows the owner their active page before it is publicly listed', () => {
    const page = {
      status: 'active',
      discoveryExempt: false,
      avatarMediaId: null,
      description: '...',
      ownerUserId: 'owner-1',
    }
    assert.equal(pageVisibleOnDirectory(page, 'owner-1'), true)
    assert.equal(pageVisibleOnDirectory(page, 'someone-else'), false)
    assert.equal(pageVisibleOnDirectory(page, null), false)
    assert.equal(
      pageVisibleOnDirectory({ ...page, status: 'draft' }, 'owner-1'),
      false,
    )
  })

  it('counts publish ledger rows after the page id is gone', () => {
    const now = new Date('2026-12-10T12:00:00.000Z')
    const events = [
      {
        id: 'e1',
        userId: 'alice',
        pageId: 'deleted-page',
        publishedAt: new Date('2026-12-09T12:00:00.000Z'),
      },
      {
        id: 'e2',
        userId: 'alice',
        pageId: 'other-page',
        publishedAt: new Date('2026-11-01T12:00:00.000Z'),
      },
      {
        id: 'e3',
        userId: 'bob',
        pageId: 'bob-page',
        publishedAt: new Date('2026-12-09T12:00:00.000Z'),
      },
    ]
    assert.equal(countRecentPagePublishEvents(events, 'alice', now), 1)
  })
})

describe('page URL resolver', () => {
  const activePage: PageUrlPageLookup = {
    id: SAMPLE_UUID,
    status: 'active',
    ownerUserId: 'alice',
    slug: 'night-ops',
  }
  const draftPage: PageUrlPageLookup = {
    id: 'b2c3d4e5-f6a7-4890-b123-456789abcdef',
    status: 'draft',
    ownerUserId: 'alice',
    slug: 'b2c3d4e5-f6a7-4890-b123-456789abcdef',
  }

  function ctx(overrides?: {
    pages?: Record<string, PageUrlPageLookup>
    handles?: Record<string, PageUrlHandleLookup>
    activeByEntity?: Record<string, string>
    mayOpenDraft?: boolean
  }) {
    const pages = overrides?.pages ?? {
      [activePage.id]: activePage,
      [draftPage.id]: draftPage,
    }
    const handles = overrides?.handles ?? {
      'night-ops': {
        kind: 'page',
        entityId: activePage.id,
        handle: 'night-ops',
        status: 'active',
      },
      'old-ops': {
        kind: 'page',
        entityId: activePage.id,
        handle: 'old-ops',
        status: 'retired',
      },
    }
    const activeByEntity = overrides?.activeByEntity ?? {
      [activePage.id]: 'night-ops',
    }
    return {
      findPageById: (id: string) => pages[id] ?? null,
      findPageHandle: (handle: string) => handles[handle] ?? null,
      findActivePageHandle: (entityId: string) => activeByEntity[entityId] ?? null,
      viewerMayOpenDraft: () => overrides?.mayOpenDraft === true,
    }
  }

  it('resolves id first and 404s for a stranger draft', () => {
    assert.deepEqual(resolvePageUrlSegment(activePage.id, ctx()), {
      kind: 'page',
      page: activePage,
      via: 'id',
    })
    assert.deepEqual(resolvePageUrlSegment(draftPage.id, ctx()), {
      kind: 'not_found',
    })
    assert.deepEqual(
      resolvePageUrlSegment(draftPage.id, ctx({ mayOpenDraft: true })),
      { kind: 'page', page: draftPage, via: 'id' },
    )
  })

  it('does not fall through to handles when the segment is id-shaped', () => {
    // Valid UUID variant nibble (8|9|a|b) so the segment is id-shaped.
    const missingId = 'c3d4e5f6-a7b8-4901-8234-56789abcdef0'
    assert.equal(isPageIdShape(missingId), true)
    assert.deepEqual(
      resolvePageUrlSegment(
        missingId,
        ctx({
          handles: {
            [missingId]: {
              kind: 'page',
              entityId: activePage.id,
              handle: missingId,
              status: 'active',
            },
          },
        }),
      ),
      { kind: 'not_found' },
    )
  })

  it('resolves an active handle', () => {
    assert.deepEqual(resolvePageUrlSegment('night-ops', ctx()), {
      kind: 'page',
      page: activePage,
      via: 'active_handle',
    })
  })

  it('301s a retired handle to the current handle while the page is active', () => {
    assert.deepEqual(resolvePageUrlSegment('old-ops', ctx()), {
      kind: 'redirect',
      to: '/feed/p/night-ops',
      status: 301,
    })
  })

  it('301s a retired handle to the id URL when there is no current handle', () => {
    assert.deepEqual(
      resolvePageUrlSegment(
        'old-ops',
        ctx({
          activeByEntity: {},
        }),
      ),
      {
        kind: 'redirect',
        to: `/feed/p/${SAMPLE_UUID}`,
        status: 301,
      },
    )
  })

  it('404s a retired handle when the page is gone', () => {
    assert.deepEqual(
      resolvePageUrlSegment(
        'old-ops',
        ctx({
          pages: {},
        }),
      ),
      { kind: 'not_found' },
    )
  })
})
