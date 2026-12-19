import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { actorMayCreateSocialEntity } from './pack-settings'
import {
  createGroupMemory,
  decideActivateGroup,
  decideCreateGroupDraft,
  decideJoinGroup,
  decideUpdateGroupDraft,
  groupVisibleToViewer,
  viewerMayResumeGroupDraft,
} from './groups'

function memory() {
  let n = 0
  return createGroupMemory({
    now: () => new Date('2026-12-19T12:00:00.000Z'),
    newId: () => `g-${++n}`,
  })
}

describe('group wizard drafts (G1)', () => {
  it('activates a general group with the chosen visibility (success path)', () => {
    const mem = memory()
    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const draft = mem.createDraft(
      {
        ownerUserId: 'alice',
        name: 'Night Ops',
        categoryId: category.category.id,
        visibility: 'closed',
      },
      { emailVerified: true, groupDraftsPerUser: 5 },
    )
    assert.equal(draft.ok, true)
    if (!draft.ok) return
    assert.equal(draft.group.status, 'draft')
    assert.equal(draft.group.slug, draft.group.id)
    assert.equal(draft.group.visibility, 'closed')
    assert.equal(draft.group.formDefinitionId, null)

    const live = mem.activate({
      groupId: draft.group.id,
      actorUserId: 'alice',
    })
    assert.equal(live.ok, true)
    if (!live.ok) return
    assert.equal(live.group.status, 'active')
    assert.equal(live.group.visibility, 'closed')
    assert.equal(live.group.slug, 'night-ops')
  })

  it('keeps a team Save draft as draft so the owner can resume (success path)', () => {
    const mem = memory()
    const category = mem.createCategory({ name: 'Team', kind: 'team' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const draft = mem.createDraft(
      {
        ownerUserId: 'alice',
        name: 'Alpha Squad',
        categoryId: category.category.id,
      },
      { emailVerified: true, groupDraftsPerUser: 5 },
    )
    assert.equal(draft.ok, true)
    if (!draft.ok) return

    const saved = mem.updateDraft({
      groupId: draft.group.id,
      actorUserId: 'alice',
      visibility: 'invite',
    })
    assert.equal(saved.ok, true)
    if (!saved.ok) return
    assert.equal(saved.group.status, 'draft')
    assert.equal(saved.group.visibility, 'invite')
    assert.equal(mem.listOwnDrafts('alice').length, 1)
    assert.equal(viewerMayResumeGroupDraft(saved.group, 'alice'), true)
  })

  it('refuses a missing name or category', () => {
    assert.deepEqual(
      decideCreateGroupDraft(
        { ownerUserId: 'alice', name: '', categoryId: 'cat-1' },
        { emailVerified: true, categoryExists: true },
      ),
      { ok: false, reason: 'invalid' },
    )
    assert.deepEqual(
      decideCreateGroupDraft(
        { ownerUserId: 'alice', name: 'Night Ops', categoryId: '' },
        { emailVerified: true, categoryExists: true },
      ),
      { ok: false, reason: 'invalid' },
    )
  })

  it('refuses a taken name and allows a save that keeps the row’s own name', () => {
    const mem = memory()
    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const first = mem.createDraft(
      {
        ownerUserId: 'alice',
        name: 'Night Ops',
        categoryId: category.category.id,
      },
      { emailVerified: true },
    )
    assert.equal(first.ok, true)
    if (!first.ok) return

    const taken = mem.createDraft(
      {
        ownerUserId: 'bob',
        name: '  night ops ',
        categoryId: category.category.id,
      },
      { emailVerified: true },
    )
    assert.deepEqual(taken, { ok: false, reason: 'name_taken' })

    const kept = mem.updateDraft({
      groupId: first.group.id,
      actorUserId: 'alice',
      name: 'Night Ops',
    })
    assert.equal(kept.ok, true)
  })

  it('refuses a stranger resume and a stranger draft wall', () => {
    const mem = memory()
    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const draft = mem.createDraft(
      {
        ownerUserId: 'alice',
        name: 'Night Ops',
        categoryId: category.category.id,
      },
      { emailVerified: true },
    )
    assert.equal(draft.ok, true)
    if (!draft.ok) return

    assert.equal(viewerMayResumeGroupDraft(draft.group, 'bob'), false)
    assert.equal(groupVisibleToViewer(draft.group, 'bob'), false)
    assert.equal(groupVisibleToViewer(draft.group, 'alice'), true)
    assert.equal(groupVisibleToViewer(draft.group, 'staff', true), true)

    const strangerUpdate = decideUpdateGroupDraft(draft.group, {
      groupId: draft.group.id,
      actorUserId: 'bob',
      name: 'Stolen',
    })
    assert.deepEqual(strangerUpdate, { ok: false, reason: 'not_owner' })

    const join = decideJoinGroup(draft.group, null, 'bob')
    assert.deepEqual(join, { ok: false, reason: 'not_found' })
  })

  it('still refuses a member when create is staff-only', () => {
    assert.equal(actorMayCreateSocialEntity('staff', false), false)
    assert.deepEqual(
      decideCreateGroupDraft(
        {
          ownerUserId: 'alice',
          name: 'Night Ops',
          categoryId: 'cat-1',
        },
        { emailVerified: true, canCreate: false, categoryExists: true },
      ),
      { ok: false, reason: 'not_allowed' },
    )
  })

  it('refuses an unverified email and the draft cap, including for staff', () => {
    assert.deepEqual(
      decideCreateGroupDraft(
        {
          ownerUserId: 'alice',
          name: 'Night Ops',
          categoryId: 'cat-1',
        },
        { emailVerified: false, categoryExists: true },
      ),
      { ok: false, reason: 'email_unverified' },
    )

    const mem = memory()
    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    for (let i = 0; i < 2; i += 1) {
      const made = mem.createDraft(
        {
          ownerUserId: 'alice',
          name: `Draft ${i}`,
          categoryId: category.category.id,
        },
        { emailVerified: true, groupDraftsPerUser: 2 },
      )
      assert.equal(made.ok, true)
    }
    const refused = mem.createDraft(
      {
        ownerUserId: 'alice',
        name: 'Too many',
        categoryId: category.category.id,
      },
      { emailVerified: true, groupDraftsPerUser: 2, canCreate: true },
    )
    assert.deepEqual(refused, { ok: false, reason: 'draft_cap' })
    assert.equal(mem.listOwnDrafts('alice').length, 2)
  })

  it('does not activate a team Create before the rank step', () => {
    const mem = memory()
    const category = mem.createCategory({ name: 'Team', kind: 'team' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const draft = mem.createDraft(
      {
        ownerUserId: 'alice',
        name: 'Alpha Squad',
        categoryId: category.category.id,
      },
      { emailVerified: true },
    )
    assert.equal(draft.ok, true)
    if (!draft.ok) return

    const activated = mem.activate({
      groupId: draft.group.id,
      actorUserId: 'alice',
    })
    assert.deepEqual(activated, { ok: false, reason: 'not_allowed' })
    assert.equal(mem.getGroup(draft.group.id)?.status, 'draft')

    const decide = decideActivateGroup(
      draft.group,
      { groupId: draft.group.id, actorUserId: 'alice' },
      { categoryKind: 'association' },
    )
    assert.deepEqual(decide, { ok: false, reason: 'not_allowed' })
  })

  it('activates a team after the rank step seeds defaults', () => {
    const mem = memory()
    const category = mem.createCategory({ name: 'Team', kind: 'team' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const draft = mem.createDraft(
      {
        ownerUserId: 'alice',
        name: 'Alpha Squad',
        categoryId: category.category.id,
      },
      { emailVerified: true },
    )
    assert.equal(draft.ok, true)
    if (!draft.ok) return

    const seeded = mem.seedDefaultRanks({
      groupId: draft.group.id,
      actorUserId: 'alice',
    })
    assert.equal(seeded.ok, true)
    if (!seeded.ok) return
    assert.equal(seeded.ranks.length, 6)

    const live = mem.activate({
      groupId: draft.group.id,
      actorUserId: 'alice',
    })
    assert.equal(live.ok, true)
    if (!live.ok) return
    assert.equal(live.group.status, 'active')
  })
})
