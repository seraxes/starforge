import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { pagePassesDiscoveryGate } from './handles'
import {
  PAGE_CONTACT_LINK_REL,
  pageAboutContactRows,
} from './page-contact'
import { type CanInteractContext } from './interact'
import { createPageMemory } from './pages'

function interactOk(): CanInteractContext {
  return {
    isBlocked: false,
    actorHidden: false,
    otherHidden: false,
    actorBannedAt: null,
    otherBannedAt: null,
  }
}

const NOW = new Date('2026-12-19T15:00:00.000Z')
const dir = dirname(fileURLToPath(import.meta.url))

function publishedPage(opts?: {
  ownerUserId?: string
  name?: string
  email?: string
  instagram?: string
  avatarMediaId?: string | null
  description?: string
}) {
  let n = 0
  const mem = createPageMemory({
    now: () => NOW,
    newId: () => {
      n += 1
      return `id-${n}`
    },
  })
  const made = mem.createDraft(
    {
      ownerUserId: opts?.ownerUserId ?? 'alice',
      name: opts?.name ?? 'Night Ops',
      categoryId: 'brand',
      description: opts?.description ?? 'A crew',
      avatarMediaId: opts?.avatarMediaId === undefined ? 'avatar-1' : opts.avatarMediaId,
      email: opts?.email ?? 'crew@nightops.test',
      instagram: opts?.instagram ?? '',
    },
    { pageDraftsPerUser: 5 },
  )
  assert.equal(made.ok, true)
  if (!made.ok) throw new Error('draft failed')
  const published = mem.publish(
    { pageId: made.page.id, actorUserId: opts?.ownerUserId ?? 'alice' },
    { pagePublishesPer7Days: 3 },
  )
  assert.equal(published.ok, true)
  if (!published.ok) throw new Error('publish failed')
  return { mem, page: published.page }
}

describe('social page contact on the live page (P2)', () => {
  it('success: owner save shows email and Instagram on About', () => {
    const { mem, page } = publishedPage()
    const saved = mem.updateSettings({
      pageId: page.id,
      actorUserId: 'alice',
      email: 'hello@nightops.test',
      instagram: '@nightops',
    })
    assert.equal(saved.ok, true)
    if (!saved.ok) return
    assert.equal(saved.page.email, 'hello@nightops.test')
    assert.equal(saved.page.instagram, '@nightops')

    const rows = pageAboutContactRows(saved.page)
    assert.deepEqual(
      rows.map((row) => row.key),
      ['email', 'instagram'],
    )
    assert.equal(rows[0]?.value, 'hello@nightops.test')
    assert.equal(rows[0]?.href, 'mailto:hello@nightops.test')
    assert.equal(rows[1]?.value, '@nightops')
    assert.equal(rows[1]?.href, 'https://www.instagram.com/nightops')
    assert.equal(PAGE_CONTACT_LINK_REL, 'nofollow ugc noopener')
  })

  it('failure: a liker cannot save contact; a non-empty invalid email is refused; a rename to a taken name is refused', () => {
    const first = publishedPage({ name: 'Night Ops' })
    const liked = first.mem.like({ pageId: first.page.id, userId: 'bob' })
    assert.equal(liked.ok, true)

    const liker = first.mem.updateSettings({
      pageId: first.page.id,
      actorUserId: 'bob',
      email: 'liker@example.test',
      instagram: '@liker',
    })
    assert.deepEqual(liker, { ok: false, reason: 'not_admin' })
    assert.equal(first.mem.getPage(first.page.id)?.email, 'crew@nightops.test')

    const invalid = first.mem.updateSettings({
      pageId: first.page.id,
      actorUserId: 'alice',
      email: 'not-an-email',
    })
    assert.deepEqual(invalid, { ok: false, reason: 'invalid_email' })

    const other = first.mem.createDraft(
      {
        ownerUserId: 'carol',
        name: 'West Ops',
        categoryId: 'team',
        email: 'west@example.test',
      },
      { pageDraftsPerUser: 5 },
    )
    assert.equal(other.ok, true)
    if (!other.ok) return
    const otherLive = first.mem.publish(
      { pageId: other.page.id, actorUserId: 'carol' },
      { pagePublishesPer7Days: 3 },
    )
    assert.equal(otherLive.ok, true)

    const renamed = first.mem.updateSettings({
      pageId: first.page.id,
      actorUserId: 'alice',
      name: 'west ops',
    })
    assert.deepEqual(renamed, { ok: false, reason: 'name_taken' })
  })

  it('lets a page admin and Social staff save contact; blank email stays allowed', () => {
    const { mem, page } = publishedPage({ email: 'crew@nightops.test' })
    const added = mem.addAdmin({
      pageId: page.id,
      actorUserId: 'alice',
      targetUserId: 'dana',
      interact: interactOk(),
    })
    assert.equal(added.ok, true)

    const adminSave = mem.updateSettings({
      pageId: page.id,
      actorUserId: 'dana',
      email: '',
      instagram: '@crew',
    })
    assert.equal(adminSave.ok, true)
    if (!adminSave.ok) return
    assert.equal(adminSave.page.email, '')
    assert.equal(adminSave.page.instagram, '@crew')

    const staffSave = mem.updateSettings(
      {
        pageId: page.id,
        actorUserId: 'staff',
        email: 'staff@nightops.test',
      },
      { staffOverride: true },
    )
    assert.equal(staffSave.ok, true)
    if (!staffSave.ok) return
    assert.equal(staffSave.page.email, 'staff@nightops.test')
  })

  it('keeps a row’s own current name and lets the admin editor save contact', () => {
    const { mem, page } = publishedPage({ name: 'Night Ops' })
    const kept = mem.updateSettings({
      pageId: page.id,
      actorUserId: 'alice',
      name: 'NIGHT OPS',
    })
    assert.equal(kept.ok, true)

    const admin = mem.adminUpdate(
      {
        pageId: page.id,
        actorUserId: 'staff',
        name: 'Night Ops',
        email: 'admin@nightops.test',
        instagram: 'https://www.instagram.com/nightops',
      },
      { staffOverride: true },
    )
    assert.equal(admin.ok, true)
    if (!admin.ok) return
    assert.equal(admin.page.email, 'admin@nightops.test')
    assert.equal(admin.page.instagram, 'https://www.instagram.com/nightops')

    const other = mem.createDraft(
      {
        ownerUserId: 'erin',
        name: 'West Ops',
        categoryId: 'team',
        email: 'west@example.test',
      },
      { pageDraftsPerUser: 5 },
    )
    assert.equal(other.ok, true)
    if (!other.ok) return
    const otherLive = mem.publish(
      { pageId: other.page.id, actorUserId: 'erin' },
      { pagePublishesPer7Days: 3 },
    )
    assert.equal(otherLive.ok, true)

    const taken = mem.adminUpdate(
      {
        pageId: page.id,
        actorUserId: 'staff',
        name: 'West Ops',
      },
      { staffOverride: true },
    )
    assert.deepEqual(taken, { ok: false, reason: 'name_taken' })

    const invalid = mem.adminUpdate(
      {
        pageId: page.id,
        actorUserId: 'staff',
        email: 'bad',
      },
      { staffOverride: true },
    )
    assert.deepEqual(invalid, { ok: false, reason: 'invalid_email' })
  })

  it('does not use contact as a discovery gate; staff save still audits', () => {
    assert.equal(
      pagePassesDiscoveryGate({
        status: 'active',
        discoveryExempt: false,
        avatarMediaId: 'avatar-1',
        description: 'A crew',
      }),
      true,
    )
    assert.equal(
      pagePassesDiscoveryGate({
        status: 'active',
        discoveryExempt: false,
        avatarMediaId: null,
        description: 'A crew',
      }),
      false,
    )

    const actions = readFileSync(join(dir, 'actions.ts'), 'utf8')
    const start = actions.indexOf('export async function adminUpdateSocialPageAction')
    const end = actions.indexOf('export async function adminDeleteSocialPageAction')
    assert.ok(start >= 0)
    assert.ok(end > start)
    const slice = actions.slice(start, end)
    assert.match(slice, /recordAdminAudit/)
    assert.match(slice, /social\.page\.update/)
  })
})
