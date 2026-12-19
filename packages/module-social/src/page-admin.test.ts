import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  decideApprovePageHandle,
  decideRejectPageHandle,
  pagePassesDiscoveryGate,
} from './handles'
import {
  decideAdminUpdatePage,
  decideDeletePage,
  type PageRecord,
} from './pages'

const NOW = new Date('2026-12-10T12:00:00.000Z')

function page(overrides: Partial<PageRecord> = {}): PageRecord {
  return {
    id: 'page-1',
    name: 'Night Ops',
    slug: 'page-1',
    description: 'A crew',
    email: '',
    telephone: '',
    website: '',
    whatsapp: '',
    tiktok: '',
    instagram: '',
    coverMediaId: null,
    avatarMediaId: 'avatar-1',
    ownerUserId: 'alice',
    sitePageId: null,
    status: 'active',
    categoryId: 'team',
    discoveryExempt: false,
    publishedAt: NOW,
    handleChangedAt: null,
    verifiedAt: null,
    extensions: {},
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

describe('social page admin (slice 7)', () => {
  it('staff update may set name, category, cover, and sitePageId', () => {
    const decision = decideAdminUpdatePage(
      page(),
      {
        pageId: 'page-1',
        actorUserId: 'staff',
        name: 'Night Ops Brand',
        description: 'Updated',
        categoryId: 'brand',
        coverMediaId: 'cover-1',
        coverFrame: { x: 40, y: 50, zoom: 1.2 },
        sitePageId: 'cms-page-9',
      },
      { now: NOW, staffOverride: true },
    )
    assert.equal(decision.ok, true)
    if (!decision.ok) return
    assert.equal(decision.page.name, 'Night Ops Brand')
    assert.equal(decision.page.categoryId, 'brand')
    assert.equal(decision.page.coverMediaId, 'cover-1')
    assert.deepEqual(decision.page.extensions.coverFrame, {
      x: 40,
      y: 50,
      zoom: 1.2,
    })
    assert.equal(decision.page.sitePageId, 'cms-page-9')
  })

  it('refuses admin update without staff override and unknown categories', () => {
    const member = decideAdminUpdatePage(
      page(),
      { pageId: 'page-1', actorUserId: 'alice', name: 'Nope' },
      { now: NOW },
    )
    assert.equal(member.ok, false)
    if (member.ok) return
    assert.equal(member.reason, 'not_admin')

    const badCategory = decideAdminUpdatePage(
      page(),
      {
        pageId: 'page-1',
        actorUserId: 'staff',
        categoryId: 'field-arena',
      },
      { now: NOW, staffOverride: true },
    )
    assert.equal(badCategory.ok, false)
    if (badCategory.ok) return
    assert.equal(badCategory.reason, 'unknown_category')
  })

  it('lets the owner or staff delete an active page; a stranger cannot', () => {
    const activeOwner = decideDeletePage(page(), 'alice')
    assert.equal(activeOwner.ok, true)
    if (!activeOwner.ok) return
    assert.equal(activeOwner.mode, 'active')

    const stranger = decideDeletePage(page(), 'bob')
    assert.equal(stranger.ok, false)
    if (stranger.ok) return
    assert.equal(stranger.reason, 'not_owner')

    const activeStaff = decideDeletePage(page(), 'staff', {
      staffOverride: true,
    })
    assert.equal(activeStaff.ok, true)
    if (!activeStaff.ok) return
    assert.equal(activeStaff.mode, 'active')

    const draftOwner = decideDeletePage(
      page({ status: 'draft', publishedAt: null }),
      'alice',
    )
    assert.equal(draftOwner.ok, true)
    if (!draftOwner.ok) return
    assert.equal(draftOwner.mode, 'draft')
  })

  it('lists when exempt even without avatar; drafts stay unlisted', () => {
    assert.equal(
      pagePassesDiscoveryGate(
        page({
          discoveryExempt: true,
          avatarMediaId: null,
          description: '',
        }),
      ),
      true,
    )
    assert.equal(
      pagePassesDiscoveryGate(page({ status: 'draft', discoveryExempt: true })),
      false,
    )
    assert.equal(
      pagePassesDiscoveryGate(
        page({
          discoveryExempt: false,
          avatarMediaId: null,
          description: 'text only',
        }),
      ),
      false,
    )
  })

  it('approve flips pending to active and retires a prior handle', () => {
    const pending = {
      id: 'h-pending',
      kind: 'page' as const,
      entityId: 'page-1',
      handle: 'night-ops',
      status: 'pending' as const,
      requesterUserId: 'alice',
      decidedByUserId: null,
      decidedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    }
    const decision = decideApprovePageHandle(
      { id: 'page-1', status: 'active', handleChangedAt: null },
      pending,
      'staff',
      {
        now: NOW,
        existingHold: { status: 'pending', entityId: 'page-1' },
        activeHandle: 'old-handle',
      },
    )
    assert.equal(decision.ok, true)
    if (!decision.ok) return
    assert.equal(decision.handle, 'night-ops')
    assert.equal(decision.active.status, 'active')
    assert.equal(decision.active.decidedByUserId, 'staff')
    assert.equal(decision.retireHandle, 'old-handle')
    assert.equal(decision.pageSlug, 'night-ops')
  })

  it('approve re-checks taken and reserved', () => {
    const pending = {
      id: 'h-pending',
      kind: 'page' as const,
      entityId: 'page-1',
      handle: 'taken-name',
      status: 'pending' as const,
      requesterUserId: 'alice',
      decidedByUserId: null,
      decidedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    }
    const taken = decideApprovePageHandle(
      { id: 'page-1', status: 'active', handleChangedAt: null },
      pending,
      'staff',
      {
        now: NOW,
        existingHold: { status: 'active', entityId: 'page-other' },
      },
    )
    assert.equal(taken.ok, false)
    if (taken.ok) return
    assert.equal(taken.reason, 'taken')

    const reserved = decideApprovePageHandle(
      { id: 'page-1', status: 'active', handleChangedAt: null },
      { ...pending, handle: 'pages' },
      'staff',
      { now: NOW },
    )
    assert.equal(reserved.ok, false)
    if (reserved.ok) return
    assert.equal(reserved.reason, 'reserved')
  })

  it('reject releases the pending hold', () => {
    const pending = {
      id: 'h-pending',
      kind: 'page' as const,
      entityId: 'page-1',
      handle: 'night-ops',
      status: 'pending' as const,
      requesterUserId: 'alice',
      decidedByUserId: null,
      decidedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    }
    const decision = decideRejectPageHandle(
      { id: 'page-1' },
      pending,
      'staff',
      { now: NOW },
    )
    assert.equal(decision.ok, true)
    if (!decision.ok) return
    assert.equal(decision.pending.status, 'rejected')
    assert.equal(decision.pending.decidedByUserId, 'staff')

    const missing = decideRejectPageHandle({ id: 'page-1' }, null, 'staff', {
      now: NOW,
    })
    assert.equal(missing.ok, false)
    if (missing.ok) return
    assert.equal(missing.reason, 'no_pending')
  })
})
