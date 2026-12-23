import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createGroupMemory } from './groups'
import { normalizeGroupRankRecord } from './group-tools'
import { canInteract, type CanInteractContext } from './interact'

function interactOk(overrides: Partial<CanInteractContext> = {}): CanInteractContext {
  return {
    isBlocked: false,
    actorHidden: false,
    otherHidden: false,
    actorBannedAt: null,
    otherBannedAt: null,
    ...overrides,
  }
}

function teamMemory() {
  return createGroupMemory({
    now: () => new Date('2026-11-20T12:00:00.000Z'),
    newId: (() => {
      let n = 0
      return () => `id-${++n}`
    })(),
  })
}

describe('group team tools', () => {
  it('lets the owner transfer the group (success path)', () => {
    const mem = teamMemory()
    const category = mem.createCategory({ name: 'Team', kind: 'team', slug: 'team' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const created = mem.createGroup({
      name: 'Alpha Squad',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const joined = mem.join(created.group.id, 'bob')
    assert.equal(joined.ok, true)
    if (!joined.ok) return

    const transferred = mem.transfer({
      groupId: created.group.id,
      actorUserId: 'alice',
      newOwnerUserId: 'bob',
      interact: interactOk(),
    })
    assert.equal(transferred.ok, true)
    if (!transferred.ok) return
    assert.equal(transferred.group.ownerUserId, 'bob')
    assert.equal(mem.getMembership(created.group.id, 'bob')?.role, 'owner')
    assert.equal(mem.getMembership(created.group.id, 'alice')?.role, 'admin')

    const deleteAsFormerOwner = mem.deleteGroup({
      groupId: created.group.id,
      actorUserId: 'alice',
    })
    assert.deepEqual(deleteAsFormerOwner, { ok: false, reason: 'not_owner' })

    const deleted = mem.deleteGroup({
      groupId: created.group.id,
      actorUserId: 'bob',
    })
    assert.deepEqual(deleted, { ok: true, groupId: created.group.id })
    assert.equal(mem.getGroup(created.group.id), null)
  })

  it('refuses when a rank tries to remove the owner or an admin (failure path)', () => {
    const mem = teamMemory()
    const category = mem.createCategory({
      name: 'Association',
      kind: 'association',
      slug: 'association',
    })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const created = mem.createGroup({
      name: 'Club House',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    assert.equal(mem.join(created.group.id, 'bob').ok, true)
    assert.equal(mem.join(created.group.id, 'carol').ok, true)
    assert.equal(mem.join(created.group.id, 'dave').ok, true)

    const promoted = mem.setMemberRole({
      groupId: created.group.id,
      actorUserId: 'alice',
      targetUserId: 'bob',
      role: 'admin',
    })
    assert.equal(promoted.ok, true)
    if (!promoted.ok) return
    assert.equal(promoted.membership.role, 'admin')

    const rank = mem.createRank({
      groupId: created.group.id,
      actorUserId: 'alice',
      name: 'Sergeant',
      canManageMembers: true,
    })
    assert.equal(rank.ok, true)
    if (!rank.ok) return

    const assigned = mem.assignRank({
      groupId: created.group.id,
      actorUserId: 'alice',
      targetUserId: 'carol',
      rankId: rank.rank.id,
    })
    assert.equal(assigned.ok, true)
    if (!assigned.ok) return
    assert.equal(assigned.membership.rankId, rank.rank.id)

    const againstOwner = mem.removeMember({
      groupId: created.group.id,
      actorUserId: 'carol',
      targetUserId: 'alice',
    })
    assert.deepEqual(againstOwner, { ok: false, reason: 'protected_member' })
    assert.equal(mem.getMembership(created.group.id, 'alice')?.role, 'owner')

    const againstAdmin = mem.removeMember({
      groupId: created.group.id,
      actorUserId: 'carol',
      targetUserId: 'bob',
    })
    assert.deepEqual(againstAdmin, { ok: false, reason: 'protected_member' })
    assert.equal(mem.getMembership(created.group.id, 'bob')?.role, 'admin')

    const againstMember = mem.removeMember({
      groupId: created.group.id,
      actorUserId: 'carol',
      targetUserId: 'dave',
    })
    assert.equal(againstMember.ok, true)
    assert.equal(mem.getMembership(created.group.id, 'dave'), null)
  })

  it('seeds six ranks, Founder label stays off the rank rows, and a new member is Recruit (success path)', () => {
    const mem = teamMemory()
    const category = mem.createCategory({ name: 'Team', kind: 'team', slug: 'team' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const created = mem.createGroup({
      name: 'Alpha Squad',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const seeded = mem.seedDefaultRanks({
      groupId: created.group.id,
      actorUserId: 'alice',
    })
    assert.equal(seeded.ok, true)
    if (!seeded.ok) return
    assert.deepEqual(
      seeded.ranks.map((row) => row.name),
      ['Co-founder', 'Officer', 'Veteran', 'Member', 'Recruit', 'Honorary member'],
    )
    assert.equal(
      seeded.ranks.some((row) => row.name === 'Founder' || row.seedId === 'founder'),
      false,
    )
    assert.equal(mem.getMembership(created.group.id, 'alice')?.role, 'owner')
    assert.equal(mem.getMembership(created.group.id, 'alice')?.rankId, null)

    const officer = seeded.ranks.find((row) => row.seedId === 'officer')
    const recruit = seeded.ranks.find((row) => row.seedId === 'recruit')
    assert.ok(officer)
    assert.ok(recruit)
    assert.equal(officer!.canRecruit, true)

    const joined = mem.join(created.group.id, 'bob')
    assert.equal(joined.ok, true)
    if (!joined.ok) return
    assert.equal(joined.membership.rankId, recruit!.id)

    const assigned = mem.assignRank({
      groupId: created.group.id,
      actorUserId: 'alice',
      targetUserId: 'bob',
      rankId: officer!.id,
    })
    assert.equal(assigned.ok, true)

    assert.equal(mem.join(created.group.id, 'carol').ok, true)
    const invited = mem.invite({
      groupId: created.group.id,
      actorUserId: 'bob',
      inviteeUserId: 'dave',
      interact: interactOk(),
    })
    assert.equal(invited.ok, true)
  })

  it('skips ranks for general, refuses an eleventh rank, and refuses rank transfer (failure path)', () => {
    const mem = teamMemory()
    const general = mem.createCategory({ name: 'General', kind: 'general', slug: 'general' })
    assert.equal(general.ok, true)
    if (!general.ok) return
    const team = mem.createCategory({ name: 'Team', kind: 'team', slug: 'team' })
    assert.equal(team.ok, true)
    if (!team.ok) return

    const open = mem.createGroup({
      name: 'Open Club',
      categoryId: general.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(open.ok, true)
    if (!open.ok) return
    const skipped = mem.seedDefaultRanks({
      groupId: open.group.id,
      actorUserId: 'alice',
    })
    assert.deepEqual(skipped, { ok: false, reason: 'not_team_tools' })
    assert.equal(mem.listRanks(open.group.id).length, 0)

    const created = mem.createGroup({
      name: 'Alpha Squad',
      categoryId: team.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    const seeded = mem.seedDefaultRanks({
      groupId: created.group.id,
      actorUserId: 'alice',
    })
    assert.equal(seeded.ok, true)
    if (!seeded.ok) return

    for (let i = 0; i < 4; i += 1) {
      const extra = mem.createRank({
        groupId: created.group.id,
        actorUserId: 'alice',
        name: `Extra ${i}`,
      })
      assert.equal(extra.ok, true)
    }
    const eleventh = mem.createRank({
      groupId: created.group.id,
      actorUserId: 'alice',
      name: 'Eleventh',
    })
    assert.deepEqual(eleventh, { ok: false, reason: 'rank_cap' })

    assert.equal(mem.join(created.group.id, 'bob').ok, true)
    const officer = seeded.ranks.find((row) => row.seedId === 'officer')
    const cofounder = seeded.ranks.find((row) => row.seedId === 'co_founder')
    assert.ok(officer && cofounder)
    assert.equal(
      mem.assignRank({
        groupId: created.group.id,
        actorUserId: 'alice',
        targetUserId: 'bob',
        rankId: officer!.id,
      }).ok,
      true,
    )
    assert.equal(mem.join(created.group.id, 'carol').ok, true)
    assert.equal(
      mem.assignRank({
        groupId: created.group.id,
        actorUserId: 'alice',
        targetUserId: 'carol',
        rankId: cofounder!.id,
      }).ok,
      true,
    )

    const officerChangesCofounder = mem.assignRank({
      groupId: created.group.id,
      actorUserId: 'bob',
      targetUserId: 'carol',
      rankId: officer!.id,
    })
    assert.deepEqual(officerChangesCofounder, { ok: false, reason: 'not_allowed' })

    const rankTransfer = mem.transfer({
      groupId: created.group.id,
      actorUserId: 'bob',
      newOwnerUserId: 'carol',
      interact: interactOk(),
    })
    assert.deepEqual(rankTransfer, { ok: false, reason: 'not_owner' })

    mem.setModeration({
      groupId: created.group.id,
      actorUserId: 'alice',
      moderation: 'admins_only',
    })
    const rankPost = mem.wallPost({
      authorUserId: 'bob',
      groupId: created.group.id,
      body: 'Officer post',
    })
    assert.deepEqual(rankPost, { ok: false, reason: 'admins_only' })
  })

  it('lets the owner rename Recruit and turn Moderate on (success path)', () => {
    const mem = teamMemory()
    const category = mem.createCategory({ name: 'Team', kind: 'team', slug: 'team' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const created = mem.createGroup({
      name: 'Alpha Squad',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'closed',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    const slug = created.group.slug

    const seeded = mem.seedDefaultRanks({
      groupId: created.group.id,
      actorUserId: 'alice',
    })
    assert.equal(seeded.ok, true)
    if (!seeded.ok) return
    const recruit = seeded.ranks.find((row) => row.seedId === 'recruit')
    assert.ok(recruit)
    assert.equal(recruit!.canModerateGroup, false)

    const renamedRank = mem.updateRank({
      groupId: created.group.id,
      actorUserId: 'alice',
      rankId: recruit!.id,
      name: 'Cadet',
      canModerateGroup: true,
    })
    assert.equal(renamedRank.ok, true)
    if (!renamedRank.ok) return
    assert.equal(renamedRank.rank.name, 'Cadet')
    assert.equal(renamedRank.rank.seedId, 'recruit')
    assert.equal(renamedRank.rank.canModerateGroup, true)

    const other = mem.createGroup({
      name: 'Bravo Squad',
      categoryId: category.category.id,
      ownerUserId: 'erin',
      visibility: 'open',
    })
    assert.equal(other.ok, true)
    if (!other.ok) return

    const taken = mem.rename({
      groupId: created.group.id,
      actorUserId: 'alice',
      name: 'Bravo Squad',
    })
    assert.deepEqual(taken, { ok: false, reason: 'name_taken' })
    assert.equal(mem.getGroup(created.group.id)?.name, 'Alpha Squad')
    assert.equal(mem.getGroup(created.group.id)?.slug, slug)

    const renamedGroup = mem.rename({
      groupId: created.group.id,
      actorUserId: 'alice',
      name: 'Alpha Company',
    })
    assert.equal(renamedGroup.ok, true)
    if (!renamedGroup.ok) return
    assert.equal(renamedGroup.group.name, 'Alpha Company')
    assert.equal(renamedGroup.group.slug, slug)

    const moderated = mem.setModeration({
      groupId: created.group.id,
      actorUserId: 'alice',
      moderation: 'moderated',
    })
    assert.equal(moderated.ok, true)
    if (!moderated.ok) return
    assert.equal(moderated.group.moderation, 'moderated')

    const staffRank = mem.updateRank(
      {
        groupId: created.group.id,
        actorUserId: 'staff',
        rankId: recruit!.id,
        name: 'Cadet',
        canModerateGroup: true,
        canSetSticky: true,
      },
      { staffOverride: true },
    )
    assert.equal(staffRank.ok, true)
    if (!staffRank.ok) return
    assert.equal(staffRank.rank.canSetSticky, true)
  })

  it('refuses a member without Set rank changing another member’s rank (failure path)', () => {
    const mem = teamMemory()
    const category = mem.createCategory({ name: 'Team', kind: 'team', slug: 'team' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const created = mem.createGroup({
      name: 'Alpha Squad',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const seeded = mem.seedDefaultRanks({
      groupId: created.group.id,
      actorUserId: 'alice',
    })
    assert.equal(seeded.ok, true)
    if (!seeded.ok) return
    const recruit = seeded.ranks.find((row) => row.seedId === 'recruit')
    const memberRank = seeded.ranks.find((row) => row.seedId === 'member')
    assert.ok(recruit && memberRank)
    assert.equal(recruit!.canSetRank, false)

    assert.equal(mem.join(created.group.id, 'bob').ok, true)
    assert.equal(mem.join(created.group.id, 'carol').ok, true)
    assert.equal(mem.getMembership(created.group.id, 'bob')?.rankId, recruit!.id)
    assert.equal(mem.getMembership(created.group.id, 'carol')?.rankId, recruit!.id)

    const refused = mem.assignRank({
      groupId: created.group.id,
      actorUserId: 'bob',
      targetUserId: 'carol',
      rankId: memberRank!.id,
    })
    assert.deepEqual(refused, { ok: false, reason: 'not_admin' })
    assert.equal(mem.getMembership(created.group.id, 'carol')?.rankId, recruit!.id)

    const selfAssign = mem.assignRank({
      groupId: created.group.id,
      actorUserId: 'alice',
      targetUserId: 'alice',
      rankId: memberRank!.id,
    })
    assert.deepEqual(selfAssign, { ok: false, reason: 'self' })
  })

  it('keeps Recruit and Remove member split when both flags are stored (success path)', () => {
    const now = new Date('2026-11-20T12:00:00.000Z')
    const rank = normalizeGroupRankRecord({
      id: 'rank-1',
      groupId: 'group-1',
      name: 'Veteran',
      sortOrder: 2,
      createdAt: now,
      updatedAt: now,
      canManageMembers: true,
      canRecruit: true,
      canRemoveMember: false,
    })
    assert.equal(rank.canRecruit, true)
    assert.equal(rank.canRemoveMember, false)
    assert.equal(rank.canManageMembers, true)
  })

  it('falls back to canManageMembers when the split flags are missing (failure path)', () => {
    const now = new Date('2026-11-20T12:00:00.000Z')
    const rank = normalizeGroupRankRecord({
      id: 'rank-1',
      groupId: 'group-1',
      name: 'Sergeant',
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
      canManageMembers: true,
    })
    assert.equal(rank.canRecruit, true)
    assert.equal(rank.canRemoveMember, true)
  })

  it('refuses transfer when the pair is blocked (blocked-user case)', () => {
    const mem = teamMemory()
    const category = mem.createCategory({ name: 'Team B', kind: 'team', slug: 'team-b' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const created = mem.createGroup({
      name: 'Blocked Cell',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.equal(mem.join(created.group.id, 'bob').ok, true)

    const interact = interactOk({ isBlocked: true })
    assert.equal(canInteract('alice', 'bob', interact), false)

    const refused = mem.transfer({
      groupId: created.group.id,
      actorUserId: 'alice',
      newOwnerUserId: 'bob',
      interact,
    })
    assert.deepEqual(refused, { ok: false, reason: 'blocked' })
    assert.equal(mem.getGroup(created.group.id)?.ownerUserId, 'alice')
  })
})
