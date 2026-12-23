import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  buildGroupPageShell,
  decideAcceptGroupInvite,
  decideDeclineGroupInvite,
  decideJoinGroup,
  decideLeaveGroup,
  decideSetGroupCover,
  createGroupMemory,
  groupCoverMediaSrc,
  inviteToGroupWithMail,
  isGroupMemberForPost,
  type InviteToGroupInput,
} from './groups'
import { canInteract, type CanInteractContext } from './interact'
import { canViewPost, type CanViewPostContext } from './posts'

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

function viewCtx(overrides: Partial<CanViewPostContext> = {}): CanViewPostContext {
  return {
    viewerUserId: 'bob',
    areFriends: false,
    isBlocked: false,
    authorHidden: false,
    isGroupMember: false,
    isPageLiker: false,
    isPageAdmin: false,
    canManagePosts: false,
    ...overrides,
  }
}

describe('groups membership + canViewPost', () => {
  it('lets an active member see a group wall post (success path)', () => {
    const mem = createGroupMemory({
      now: () => new Date('2026-11-20T12:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })

    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const created = mem.createGroup({
      name: 'Night Ops',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const joined = mem.join(created.group.id, 'bob')
    assert.equal(joined.ok, true)
    if (!joined.ok) return
    assert.equal(joined.membership.status, 'active')

    const wall = mem.wallPost({
      authorUserId: 'alice',
      groupId: created.group.id,
      body: 'Briefing at 20:00',
    })
    assert.equal(wall.ok, true)
    if (!wall.ok) return
    assert.equal(wall.post.audience, 'group')
    assert.equal(wall.post.groupId, created.group.id)

    const membership = mem.getMembership(created.group.id, 'bob')
    assert.equal(isGroupMemberForPost(wall.post.groupId, membership), true)
    assert.equal(
      canViewPost(
        wall.post,
        viewCtx({
          viewerUserId: 'bob',
          isGroupMember: isGroupMemberForPost(wall.post.groupId, membership),
        }),
      ),
      true,
    )
  })

  it('refuses canViewPost for a non-member (failure path)', () => {
    const mem = createGroupMemory({
      now: () => new Date('2026-11-20T12:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })

    const category = mem.createCategory({ name: 'Team', kind: 'team', slug: 'team' })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const created = mem.createGroup({
      name: 'Closed Cell',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'closed',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const wall = mem.wallPost({
      authorUserId: 'alice',
      groupId: created.group.id,
      body: 'Members only',
    })
    assert.equal(wall.ok, true)
    if (!wall.ok) return

    const strangerMembership = mem.getMembership(created.group.id, 'carol')
    assert.equal(strangerMembership, null)
    assert.equal(isGroupMemberForPost(wall.post.groupId, strangerMembership), false)
    assert.equal(
      canViewPost(
        wall.post,
        viewCtx({
          viewerUserId: 'carol',
          isGroupMember: isGroupMemberForPost(wall.post.groupId, strangerMembership),
        }),
      ),
      false,
    )
  })

  it('refuses a group invite when the pair is blocked (blocked-user case)', async () => {
    const mem = createGroupMemory({
      now: () => new Date('2026-11-20T12:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })

    const category = mem.createCategory({
      name: 'Association',
      kind: 'association',
      slug: 'association',
    })
    assert.equal(category.ok, true)
    if (!category.ok) return

    const created = mem.createGroup({
      name: 'Airsoft Club',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const interact = interactOk({ isBlocked: true })
    assert.equal(canInteract('alice', 'bob', interact), false)

    const inviteInput: InviteToGroupInput = {
      groupId: created.group.id,
      actorUserId: 'alice',
      inviteeUserId: 'bob',
      interact,
    }
    const refused = mem.invite(inviteInput)
    assert.deepEqual(refused, { ok: false, reason: 'blocked' })
    assert.equal(mem.getMembership(created.group.id, 'bob'), null)

    let emitCalls = 0
    const withMail = await inviteToGroupWithMail(
      () => mem.invite(inviteInput),
      async () => {
        emitCalls += 1
      },
    )
    assert.deepEqual(withMail, { ok: false, reason: 'blocked' })
    assert.equal(emitCalls, 0)
  })
})

describe('closed-group join approval', () => {
  function closedMemory() {
    return createGroupMemory({
      now: () => new Date('2026-11-20T12:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })
  }

  function seedClosedGroup() {
    const mem = closedMemory()
    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) throw new Error('category')
    const created = mem.createGroup({
      name: 'Closed Cell',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'closed',
    })
    assert.equal(created.ok, true)
    if (!created.ok) throw new Error('group')
    return { mem, groupId: created.group.id }
  }

  it('approves a requested member to active (success path)', () => {
    const { mem, groupId } = seedClosedGroup()
    const requested = mem.join(groupId, 'bob')
    assert.equal(requested.ok, true)
    if (!requested.ok) return
    assert.equal(requested.membership.status, 'requested')

    const approved = mem.approveJoin({
      groupId,
      actorUserId: 'alice',
      targetUserId: 'bob',
    })
    assert.equal(approved.ok, true)
    if (!approved.ok) return
    assert.equal(approved.membership.status, 'active')
    assert.equal(mem.getMembership(groupId, 'bob')?.status, 'active')
  })

  it('refuses stranger, ordinary member, banned, already active, and over cap (failure path)', () => {
    const { mem, groupId } = seedClosedGroup()
    assert.equal(mem.join(groupId, 'bob').ok, true)

    assert.deepEqual(
      mem.approveJoin({
        groupId,
        actorUserId: 'carol',
        targetUserId: 'bob',
      }),
      { ok: false, reason: 'not_allowed' },
    )

    assert.equal(mem.join(groupId, 'dave').ok, true)
    // Open join is not used here; promote dave via approve first then treat as member.
    // dave is still requested — approve him, then he cannot approve bob.
    assert.equal(
      mem.approveJoin({
        groupId,
        actorUserId: 'alice',
        targetUserId: 'dave',
      }).ok,
      true,
    )
    assert.deepEqual(
      mem.approveJoin({
        groupId,
        actorUserId: 'dave',
        targetUserId: 'bob',
      }),
      { ok: false, reason: 'not_allowed' },
    )

    assert.deepEqual(
      mem.approveJoin(
        {
          groupId,
          actorUserId: 'alice',
          targetUserId: 'bob',
        },
        { actorBannedAt: new Date('2026-11-01T00:00:00.000Z') },
      ),
      { ok: false, reason: 'banned' },
    )

    assert.equal(
      mem.approveJoin({
        groupId,
        actorUserId: 'alice',
        targetUserId: 'bob',
      }).ok,
      true,
    )
    assert.deepEqual(
      mem.approveJoin({
        groupId,
        actorUserId: 'alice',
        targetUserId: 'bob',
      }),
      { ok: false, reason: 'already_member' },
    )

    assert.equal(mem.join(groupId, 'erin').ok, true)
    assert.deepEqual(
      mem.approveJoin(
        {
          groupId,
          actorUserId: 'alice',
          targetUserId: 'erin',
        },
        { activeMemberCount: 2, maxGroupMembers: 2 },
      ),
      { ok: false, reason: 'member_cap' },
    )
  })

  it('declines a request so the person can ask again (failure / clear path)', () => {
    const { mem, groupId } = seedClosedGroup()
    assert.equal(mem.join(groupId, 'bob').ok, true)

    const declined = mem.declineJoin({
      groupId,
      actorUserId: 'alice',
      targetUserId: 'bob',
    })
    assert.equal(declined.ok, true)
    if (!declined.ok) return
    assert.equal(mem.getMembership(groupId, 'bob'), null)

    const again = mem.join(groupId, 'bob')
    assert.equal(again.ok, true)
    if (!again.ok) return
    assert.equal(again.membership.status, 'requested')
  })
})

describe('invite-only groups', () => {
  function inviteMemory() {
    return createGroupMemory({
      now: () => new Date('2026-11-20T12:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })
  }

  function seedInviteGroup() {
    const mem = inviteMemory()
    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) throw new Error('category')
    const created = mem.createGroup({
      name: 'Invite Cell',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'invite',
    })
    assert.equal(created.ok, true)
    if (!created.ok) throw new Error('group')
    return { mem, group: created.group }
  }

  it('lets an invited member become active (success path)', () => {
    const { mem, group } = seedInviteGroup()
    const invited = mem.invite({
      groupId: group.id,
      actorUserId: 'alice',
      inviteeUserId: 'bob',
      interact: interactOk(),
    })
    assert.equal(invited.ok, true)
    if (!invited.ok) return
    assert.equal(invited.membership.status, 'invited')
    assert.equal(group.visibility, 'invite')

    const accepted = decideAcceptGroupInvite(group, invited.membership, 'bob')
    assert.equal(accepted.ok, true)
    if (!accepted.ok) return
    assert.equal(accepted.membership.status, 'active')
  })

  it('refuses a stranger with no membership row (failure path)', () => {
    const { mem, group } = seedInviteGroup()
    assert.equal(mem.getMembership(group.id, 'carol'), null)

    const decision = decideJoinGroup(group, null, 'carol')
    assert.deepEqual(decision, { ok: false, reason: 'invite_only' })

    const joined = mem.join(group.id, 'carol')
    assert.deepEqual(joined, { ok: false, reason: 'invite_only' })
    assert.equal(mem.getMembership(group.id, 'carol'), null)
  })

  it('lets an invited member accept under the cap (success path)', () => {
    const { mem, group } = seedInviteGroup()
    const invited = mem.invite({
      groupId: group.id,
      actorUserId: 'alice',
      inviteeUserId: 'bob',
      interact: interactOk(),
    })
    assert.equal(invited.ok, true)
    if (!invited.ok) return
    const accepted = mem.acceptInvite(group.id, 'bob', {
      maxGroupMembers: 2,
      activeMemberCount: 1,
    })
    assert.equal(accepted.ok, true)
    if (!accepted.ok) return
    assert.equal(accepted.membership.status, 'active')
  })

  it('refuses invite accept at maxGroupMembers (failure path)', () => {
    const { mem, group } = seedInviteGroup()
    const invited = mem.invite({
      groupId: group.id,
      actorUserId: 'alice',
      inviteeUserId: 'bob',
      interact: interactOk(),
    })
    assert.equal(invited.ok, true)
    if (!invited.ok) return
    const accepted = decideAcceptGroupInvite(group, invited.membership, 'bob', {
      maxGroupMembers: 1,
      activeMemberCount: 1,
    })
    assert.deepEqual(accepted, { ok: false, reason: 'member_cap' })
  })

  it('refuses a banned invitee on accept (failure path)', () => {
    const { mem, group } = seedInviteGroup()
    const invited = mem.invite({
      groupId: group.id,
      actorUserId: 'alice',
      inviteeUserId: 'bob',
      interact: interactOk(),
    })
    assert.equal(invited.ok, true)
    if (!invited.ok) return
    const accepted = decideAcceptGroupInvite(group, invited.membership, 'bob', {
      actorBannedAt: new Date('2026-12-01T00:00:00.000Z'),
    })
    assert.deepEqual(accepted, { ok: false, reason: 'banned' })
  })
})

describe('group wall write check', () => {
  it('lets an active member post a clean wall body (success path)', () => {
    const mem = createGroupMemory({
      now: () => new Date('2026-11-20T12:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })
    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) return
    const created = mem.createGroup({
      name: 'Wall Cell',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    const wall = mem.wallPost(
      {
        authorUserId: 'alice',
        groupId: created.group.id,
        body: 'Briefing at 20:00',
      },
      { blockedWords: ['spam'] },
    )
    assert.equal(wall.ok, true)
  })

  it('refuses a blocked word on group wall create (failure path)', () => {
    const mem = createGroupMemory({
      now: () => new Date('2026-11-20T12:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })
    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) return
    const created = mem.createGroup({
      name: 'Wall Cell',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    const wall = mem.wallPost(
      {
        authorUserId: 'alice',
        groupId: created.group.id,
        body: 'this is spam',
      },
      { blockedWords: ['spam'] },
    )
    assert.deepEqual(wall, { ok: false, reason: 'blocked_word' })
  })
})

describe('group page shell', () => {
  it('lets an active member see the member list and wall (success path)', () => {
    const mem = createGroupMemory({
      now: () => new Date('2026-11-20T12:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })
    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) return
    const created = mem.createGroup({
      name: 'Night Ops',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
      coverMediaId: 'cover-1',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.equal(mem.join(created.group.id, 'bob').ok, true)

    const membership = mem.getMembership(created.group.id, 'bob')
    const shell = buildGroupPageShell({
      coverMediaId: created.group.coverMediaId,
      membership,
    })
    assert.equal(shell.showMembersList, true)
    assert.equal(shell.showWall, true)
    assert.equal(shell.coverSrc, '/api/media/cover-1')
    assert.equal(shell.coverFrame, null)
    assert.equal(groupCoverMediaSrc(created.group.coverMediaId), '/api/media/cover-1')

    const wall = mem.wallPost({
      authorUserId: 'alice',
      groupId: created.group.id,
      body: 'Briefing',
    })
    assert.equal(wall.ok, true)
    if (!wall.ok) return
    assert.equal(
      canViewPost(
        wall.post,
        viewCtx({
          viewerUserId: 'bob',
          isGroupMember: isGroupMemberForPost(wall.post.groupId, membership),
        }),
      ),
      true,
    )
  })

  it('hides the member list and cover when unset, and refuses a stranger wall (failure path)', () => {
    const mem = createGroupMemory({
      now: () => new Date('2026-11-20T12:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })
    const category = mem.createCategory({ name: 'Team', kind: 'team', slug: 'team' })
    assert.equal(category.ok, true)
    if (!category.ok) return
    const created = mem.createGroup({
      name: 'Closed Cell',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'closed',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.equal(created.group.coverMediaId, null)

    const strangerMembership = mem.getMembership(created.group.id, 'carol')
    const shell = buildGroupPageShell({
      coverMediaId: created.group.coverMediaId,
      membership: strangerMembership,
    })
    assert.equal(shell.showMembersList, false)
    assert.equal(shell.showWall, false)
    assert.equal(shell.coverSrc, null)
    assert.equal(shell.coverFrame, null)
    assert.equal(groupCoverMediaSrc(null), '')
    assert.equal(groupCoverMediaSrc(''), '')

    const wall = mem.wallPost({
      authorUserId: 'alice',
      groupId: created.group.id,
      body: 'Members only',
    })
    assert.equal(wall.ok, true)
    if (!wall.ok) return
    assert.equal(
      canViewPost(
        wall.post,
        viewCtx({
          viewerUserId: 'carol',
          isGroupMember: isGroupMemberForPost(wall.post.groupId, strangerMembership),
        }),
      ),
      false,
    )
  })

  it('lets owner set cover frame and refuses members (success + failure)', () => {
    const mem = createGroupMemory({
      now: () => new Date('2026-11-20T12:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })
    const category = mem.createCategory({ name: 'General', kind: 'general', slug: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) return
    const created = mem.createGroup({
      name: 'Cover Club',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.equal(mem.join(created.group.id, 'bob').ok, true)

    const owner = mem.getMembership(created.group.id, 'alice')
    const member = mem.getMembership(created.group.id, 'bob')
    const frame = { x: 20, y: 40, zoom: 1.5 }
    const ok = decideSetGroupCover(created.group, owner, {
      coverMediaId: 'media-cover',
      coverFrame: frame,
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.group.coverMediaId, 'media-cover')
    assert.deepEqual(ok.group.extensions.coverFrame, frame)

    const shell = buildGroupPageShell({
      coverMediaId: ok.group.coverMediaId,
      membership: owner,
      extensions: ok.group.extensions,
    })
    assert.deepEqual(shell.coverFrame, frame)

    const refused = decideSetGroupCover(created.group, member, {
      coverMediaId: 'media-cover',
      coverFrame: frame,
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.equal(refused.reason, 'not_admin')
  })
})

describe('group wall policy defaults', () => {
  it('creates a group as not_moderated so a member post is visible at once (success path)', () => {
    const mem = createGroupMemory({
      now: () => new Date('2026-12-19T12:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })
    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) return
    const created = mem.createGroup({
      name: 'Open Wall',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.equal(created.group.moderation, 'not_moderated')
    assert.equal(mem.join(created.group.id, 'bob').ok, true)
    const wall = mem.wallPost({
      authorUserId: 'bob',
      groupId: created.group.id,
      body: 'Hello wall',
    })
    assert.equal(wall.ok, true)
    if (!wall.ok) return
    assert.equal(wall.post.groupHold, false)
  })

  it('refuses a member wall post after the stored policy is admins_only (failure path)', () => {
    const mem = createGroupMemory({
      now: () => new Date('2026-12-19T12:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })
    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) return
    const created = mem.createGroup({
      name: 'Admins Wall',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.equal(mem.join(created.group.id, 'bob').ok, true)
    const switched = mem.setModeration({
      groupId: created.group.id,
      actorUserId: 'alice',
      moderation: 'admins_only',
    })
    assert.equal(switched.ok, true)
    const wall = mem.wallPost({
      authorUserId: 'bob',
      groupId: created.group.id,
      body: 'Nope',
    })
    assert.deepEqual(wall, { ok: false, reason: 'admins_only' })
  })
})

describe('leave group and decline invite', () => {
  function leaveMemory() {
    return createGroupMemory({
      now: () => new Date('2026-12-23T12:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })
  }

  function seedOpenGroup() {
    const mem = leaveMemory()
    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) throw new Error('category')
    const created = mem.createGroup({
      name: 'Leave Cell',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'open',
    })
    assert.equal(created.ok, true)
    if (!created.ok) throw new Error('group')
    return { mem, group: created.group }
  }

  function seedInviteGroup() {
    const mem = leaveMemory()
    const category = mem.createCategory({ name: 'General', kind: 'general' })
    assert.equal(category.ok, true)
    if (!category.ok) throw new Error('category')
    const created = mem.createGroup({
      name: 'Invite Leave Cell',
      categoryId: category.category.id,
      ownerUserId: 'alice',
      visibility: 'invite',
    })
    assert.equal(created.ok, true)
    if (!created.ok) throw new Error('group')
    return { mem, group: created.group }
  }

  it('lets an active member leave and an invitee decline (success path)', () => {
    const { mem, group } = seedOpenGroup()
    assert.equal(mem.join(group.id, 'bob').ok, true)
    const left = mem.leave(group.id, 'bob')
    assert.equal(left.ok, true)
    if (!left.ok) return
    assert.equal(left.left.userId, 'bob')
    assert.equal(mem.getMembership(group.id, 'bob'), null)
    assert.equal(mem.getMembership(group.id, 'alice')?.role, 'owner')

    const invite = seedInviteGroup()
    const invited = invite.mem.invite({
      groupId: invite.group.id,
      actorUserId: 'alice',
      inviteeUserId: 'bob',
      interact: interactOk(),
    })
    assert.equal(invited.ok, true)
    if (!invited.ok) return
    const declined = invite.mem.declineInvite(invite.group.id, 'bob')
    assert.equal(declined.ok, true)
    if (!declined.ok) return
    assert.equal(declined.declined.status, 'invited')
    assert.equal(invite.mem.getMembership(invite.group.id, 'bob'), null)
  })

  it('refuses owner leave and decline with no invite (failure path)', () => {
    const { mem, group } = seedOpenGroup()
    const owner = mem.getMembership(group.id, 'alice')
    const ownerLeave = decideLeaveGroup(group, owner, 'alice')
    assert.deepEqual(ownerLeave, { ok: false, reason: 'protected_member' })
    assert.equal(mem.leave(group.id, 'alice').ok, false)
    assert.equal(mem.getMembership(group.id, 'alice')?.role, 'owner')

    const strangerLeave = mem.leave(group.id, 'carol')
    assert.deepEqual(strangerLeave, { ok: false, reason: 'not_member' })

    const invite = seedInviteGroup()
    const missing = decideDeclineGroupInvite(invite.group, null, 'bob')
    assert.deepEqual(missing, { ok: false, reason: 'not_invited' })
    assert.deepEqual(invite.mem.declineInvite(invite.group.id, 'bob'), {
      ok: false,
      reason: 'not_invited',
    })
    assert.equal(invite.mem.getMembership(invite.group.id, 'bob'), null)
  })
})
