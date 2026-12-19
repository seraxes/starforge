import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  decideCancelPageHandlePending,
  decideClaimPageHandle,
  pageHandleChangeAllowed,
  pagePassesDiscoveryGate,
} from './handles'
import {
  decideUpdatePageSettings,
  pageSetupChecklistHrefs,
  pageSetupChecklistItems,
  readPageShellTabs,
} from './pages'
import { entityImageEditDialog } from './entity-image'
import {
  DEFAULT_SOCIAL_MODULE_SETTINGS,
  decideSocialPackSettings,
} from './pack-settings'

const PAGE = {
  id: 'page-1',
  ownerUserId: 'alice',
  status: 'active',
  handleChangedAt: null as Date | null,
}

describe('social page handles (slice 6)', () => {
  it('auto-accepts a first claim and does not retire an id URL', () => {
    const decision = decideClaimPageHandle(
      PAGE,
      { pageId: 'page-1', actorUserId: 'alice', handle: 'Night-Ops' },
      {
        now: new Date('2026-12-10T12:00:00.000Z'),
        newId: () => 'h1',
        approvalMode: 'auto',
        existingHold: null,
        activeHandle: null,
      },
    )
    assert.equal(decision.ok, true)
    if (!decision.ok || decision.mode !== 'auto') return
    assert.equal(decision.handle, 'night-ops')
    assert.equal(decision.pageSlug, 'night-ops')
    assert.equal(decision.retireHandle, null)
    assert.equal(decision.active.status, 'active')
  })

  it('returns taken or reserved on the field when the hold conflicts', () => {
    const taken = decideClaimPageHandle(
      PAGE,
      { pageId: 'page-1', actorUserId: 'alice', handle: 'night-ops' },
      {
        approvalMode: 'auto',
        existingHold: { status: 'active', entityId: 'page-other' },
      },
    )
    assert.equal(taken.ok, false)
    if (taken.ok) return
    assert.equal(taken.reason, 'taken')
    assert.equal(taken.availability, 'taken')

    const reserved = decideClaimPageHandle(
      PAGE,
      { pageId: 'page-1', actorUserId: 'alice', handle: 'night-ops' },
      {
        approvalMode: 'auto',
        existingHold: { status: 'retired', entityId: 'page-old' },
      },
    )
    assert.equal(reserved.ok, false)
    if (reserved.ok) return
    assert.equal(reserved.reason, 'reserved')
  })

  it('review mode inserts pending and refuses a second pending per page', () => {
    const first = decideClaimPageHandle(
      PAGE,
      { pageId: 'page-1', actorUserId: 'alice', handle: 'night-ops' },
      {
        now: new Date('2026-12-10T12:00:00.000Z'),
        newId: () => 'pend-1',
        approvalMode: 'review',
        pendingForPage: null,
        pendingCountForUser: 0,
        pendingCap: 3,
      },
    )
    assert.equal(first.ok, true)
    if (!first.ok || first.mode !== 'review') return
    assert.equal(first.pending.status, 'pending')
    assert.equal(first.pending.handle, 'night-ops')

    const second = decideClaimPageHandle(
      PAGE,
      { pageId: 'page-1', actorUserId: 'alice', handle: 'other-ops' },
      {
        approvalMode: 'review',
        pendingForPage: first.pending,
        pendingCountForUser: 1,
        pendingCap: 3,
      },
    )
    assert.equal(second.ok, false)
    if (second.ok) return
    assert.equal(second.reason, 'already_pending')
  })

  it('checks the pending cap in decide (same gate the transaction uses)', () => {
    const capped = decideClaimPageHandle(
      PAGE,
      { pageId: 'page-1', actorUserId: 'alice', handle: 'night-ops' },
      {
        approvalMode: 'review',
        pendingForPage: null,
        pendingCountForUser: 3,
        pendingCap: 3,
      },
    )
    assert.equal(capped.ok, false)
    if (capped.ok) return
    assert.equal(capped.reason, 'pending_cap')
  })

  it('refuses a later change until handleChangedAt is older than the interval', () => {
    const now = new Date('2026-12-10T12:00:00.000Z')
    const recent = new Date('2026-12-01T12:00:00.000Z')
    const tooSoon = decideClaimPageHandle(
      { ...PAGE, handleChangedAt: recent },
      { pageId: 'page-1', actorUserId: 'alice', handle: 'new-ops' },
      {
        now,
        approvalMode: 'auto',
        activeHandle: 'old-ops',
        changeIntervalDays: 30,
      },
    )
    assert.equal(tooSoon.ok, false)
    if (tooSoon.ok) return
    assert.equal(tooSoon.reason, 'change_too_soon')
    assert.equal(pageHandleChangeAllowed(recent, 30, now), false)

    const allowed = decideClaimPageHandle(
      { ...PAGE, handleChangedAt: recent },
      { pageId: 'page-1', actorUserId: 'alice', handle: 'new-ops' },
      {
        now: new Date('2027-01-15T12:00:00.000Z'),
        newId: (() => {
          let n = 0
          return () => `id-${++n}`
        })(),
        approvalMode: 'auto',
        activeHandle: 'old-ops',
        changeIntervalDays: 30,
      },
    )
    assert.equal(allowed.ok, true)
    if (!allowed.ok || allowed.mode !== 'auto') return
    assert.equal(allowed.retireHandle, 'old-ops')
    assert.equal(allowed.pageSlug, 'new-ops')
  })

  it('cancels a pending request and releases the hold (rejected)', () => {
    const pending = {
      id: 'pend-1',
      kind: 'page' as const,
      entityId: 'page-1',
      handle: 'night-ops',
      status: 'pending' as const,
      requesterUserId: 'alice',
      decidedByUserId: null,
      decidedAt: null,
      createdAt: new Date('2026-12-10T12:00:00.000Z'),
      updatedAt: new Date('2026-12-10T12:00:00.000Z'),
    }
    const cancelled = decideCancelPageHandlePending(
      { id: 'page-1', ownerUserId: 'alice' },
      pending,
      'alice',
      { now: new Date('2026-12-10T13:00:00.000Z') },
    )
    assert.equal(cancelled.ok, true)
    if (!cancelled.ok) return
    assert.equal(cancelled.pending.status, 'rejected')
  })

  it('opens Adjust when a page or group image exists, otherwise the library', () => {
    assert.equal(entityImageEditDialog('media-1'), 'frame')
    assert.equal(entityImageEditDialog(null), 'library')
    assert.equal(entityImageEditDialog('  '), 'library')
  })

  it('sends setup checklist links to the About tab where the forms mount', () => {
    const hrefs = pageSetupChecklistHrefs('/en/feed/p/night-ops')
    assert.equal(hrefs.settingsHref, '/en/feed/p/night-ops?tab=about#page-settings')
    assert.equal(hrefs.handleHref, '/en/feed/p/night-ops?tab=about#page-handle')
    assert.equal(pageSetupChecklistHrefs('').settingsHref, '?tab=about#page-settings')
  })

  it('drops finished setup checklist items and keeps drafts out of discovery', () => {
    assert.deepEqual(
      pageSetupChecklistItems({
        avatarMediaId: null,
        description: '',
        hasHandle: false,
      }),
      ['avatar', 'description', 'handle'],
    )
    assert.deepEqual(
      pageSetupChecklistItems({
        avatarMediaId: 'm1',
        description: 'Hello',
        hasHandle: true,
      }),
      [],
    )
    assert.equal(
      pagePassesDiscoveryGate({
        status: 'draft',
        discoveryExempt: true,
        avatarMediaId: 'm1',
        description: 'Hello',
      }),
      false,
    )
    assert.equal(
      pagePassesDiscoveryGate({
        status: 'active',
        discoveryExempt: true,
        avatarMediaId: null,
        description: '',
      }),
      true,
    )
  })

  it('reads snapshotted tabs and accepts handle pack settings', () => {
    assert.deepEqual(readPageShellTabs({ tabs: ['wall', 'about', 'calendar'] }), [
      'wall',
      'about',
      'calendar',
    ])
    assert.deepEqual(readPageShellTabs({}), [
      'wall',
      'members',
      'about',
      'calendar',
    ])

    const saved = decideSocialPackSettings({
      ...DEFAULT_SOCIAL_MODULE_SETTINGS,
      pageHandleApprovalMode: 'review',
      pageHandleChangeIntervalDays: 30,
      pageHandlePendingPerUser: 3,
    })
    assert.equal(saved.ok, true)
    if (!saved.ok) return
    assert.equal(saved.settings.pageHandleApprovalMode, 'review')
    assert.equal(saved.settings.pageHandleChangeIntervalDays, 30)
    assert.equal(saved.settings.pageHandlePendingPerUser, 3)

    const bad = decideSocialPackSettings({
      ...DEFAULT_SOCIAL_MODULE_SETTINGS,
      pageHandleApprovalMode: 'maybe',
    })
    assert.equal(bad.ok, false)
  })

  it('lets the owner update description and avatar on a live page', () => {
    const page = {
      id: 'page-1',
      name: 'Night Ops',
      slug: 'page-1',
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
      status: 'active' as const,
      categoryId: 'brand',
      discoveryExempt: false,
      publishedAt: new Date('2026-12-10T12:00:00.000Z'),
      handleChangedAt: null,
      verifiedAt: null,
      extensions: {},
      createdAt: new Date('2026-12-10T12:00:00.000Z'),
      updatedAt: new Date('2026-12-10T12:00:00.000Z'),
    }
    const updated = decideUpdatePageSettings(
      page,
      true,
      {
        pageId: 'page-1',
        actorUserId: 'alice',
        description: 'A squad page',
        avatarMediaId: 'media-avatar',
      },
      { now: new Date('2026-12-10T13:00:00.000Z') },
    )
    assert.equal(updated.ok, true)
    if (!updated.ok) return
    assert.equal(updated.page.description, 'A squad page')
    assert.equal(updated.page.avatarMediaId, 'media-avatar')
  })
})
