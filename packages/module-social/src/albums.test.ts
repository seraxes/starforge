import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  canViewAlbum,
  createAlbumMemory,
  decideCreateAlbum,
  decideDeleteAlbum,
  decideRemoveAlbumItem,
  type AlbumOwnerType,
} from './albums'
import {
  albumOwnerMediaAccess,
  canViewBoundMedia,
  type CanViewPostContext,
} from './posts'
import { actorMayCreateGroupAlbum } from './group-tools'
import { canInteract, type CanInteractContext } from './interact'
import type { MediaResolveResult } from './posts'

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

const library = new Map<string, MediaResolveResult>([
  ['img-1', { mediaId: 'img-1', mimeType: 'image/jpeg' }],
  ['img-2', { mediaId: 'img-2', mimeType: 'image/png' }],
  ['vid-1', { mediaId: 'vid-1', mimeType: 'video/mp4' }],
])

function resolveKnown(mediaId: string): MediaResolveResult | null {
  return library.get(mediaId.trim()) ?? null
}

function photoCtx(
  overrides: Partial<CanViewPostContext> = {},
): CanViewPostContext {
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

function mem() {
  return createAlbumMemory({
    now: () => new Date('2026-11-20T12:00:00.000Z'),
    newId: (() => {
      let n = 0
      return () => `id-${++n}`
    })(),
    resolveMedia: resolveKnown,
  })
}

describe('albums member / group / page', () => {
  it('adds a known mediaId to member, group, and page albums (success path)', () => {
    const albums = mem()

    const member = albums.create({
      title: 'Trip photos',
      ownerType: 'user',
      ownerId: 'alice',
      createdByUserId: 'alice',
    })
    assert.equal(member.ok, true)
    if (!member.ok) return

    const memberItem = albums.addItem({
      albumId: member.album.id,
      mediaId: 'img-1',
      actorUserId: 'alice',
    })
    assert.equal(memberItem.ok, true)
    if (!memberItem.ok) return
    assert.equal(memberItem.write, 'insert')
    assert.equal(memberItem.item.mediaId, 'img-1')
    assert.equal(albums.listItems(member.album.id).length, 1)

    const group = albums.create({
      title: 'Squad gallery',
      ownerType: 'group',
      ownerId: 'group-1',
      createdByUserId: 'bob',
      isGroupMember: true,
    })
    assert.equal(group.ok, true)
    if (!group.ok) return
    const groupItem = albums.addItem({
      albumId: group.album.id,
      mediaId: 'img-2',
      actorUserId: 'bob',
      isGroupMember: true,
    })
    assert.equal(groupItem.ok, true)
    if (!groupItem.ok) return
    assert.equal(groupItem.item.mediaId, 'img-2')

    const page = albums.create({
      title: 'Brand shots',
      ownerType: 'page' satisfies AlbumOwnerType,
      ownerId: 'page-1',
      createdByUserId: 'carol',
      isPageAdmin: true,
    })
    assert.equal(page.ok, true)
    if (!page.ok) return
    const pageItem = albums.addItem({
      albumId: page.album.id,
      mediaId: 'img-1',
      actorUserId: 'carol',
      isPageAdmin: true,
    })
    assert.equal(pageItem.ok, true)
    if (!pageItem.ok) return
    assert.equal(pageItem.item.mediaId, 'img-1')

    // Owner can view their member album.
    assert.equal(
      canViewAlbum(member.album, {
        viewerUserId: 'alice',
        interact: interactOk(),
      }),
      true,
    )
  })

  it('adds one owned video to a member album (success path)', () => {
    const albums = mem()
    const member = albums.create({
      title: 'Clips',
      ownerType: 'user',
      ownerId: 'alice',
      createdByUserId: 'alice',
    })
    assert.equal(member.ok, true)
    if (!member.ok) return
    const item = albums.addItem({
      albumId: member.album.id,
      mediaId: 'vid-1',
      actorUserId: 'alice',
    })
    assert.equal(item.ok, true)
    if (!item.ok) return
    assert.equal(item.item.mediaId, 'vid-1')
  })

  it('refuses an unknown mediaId (failure path)', () => {
    const albums = mem()
    const created = albums.create({
      title: 'Empty start',
      ownerType: 'user',
      ownerId: 'alice',
      createdByUserId: 'alice',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const refused = albums.addItem({
      albumId: created.album.id,
      mediaId: 'does-not-exist',
      actorUserId: 'alice',
    })
    assert.deepEqual(refused, { ok: false, reason: 'unknown_media' })
    assert.equal(albums.listItems(created.album.id).length, 0)

    const coverRefused = albums.create({
      title: 'Bad cover',
      ownerType: 'user',
      ownerId: 'alice',
      createdByUserId: 'alice',
      coverMediaId: 'missing-cover',
    })
    assert.deepEqual(coverRefused, { ok: false, reason: 'unknown_media' })
  })

  it('lets any active member create a general-group album, and uses Create albums on a ranked team', () => {
    assert.equal(
      actorMayCreateGroupAlbum({
        categoryKind: 'general',
        rankCount: 0,
        membership: {
          id: 'm1',
          groupId: 'g1',
          userId: 'bob',
          role: 'member',
          status: 'active',
          invitedByUserId: null,
          rankId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        rank: null,
      }),
      true,
    )
    const recruitRank = {
      id: 'r-recruit',
      groupId: 'g1',
      name: 'Recruit',
      sortOrder: 4,
      canAnnounce: false,
      canManageDocuments: false,
      canManageCalendar: false,
      canManageMembers: false,
      canSetRank: false,
      assignableRankIds: [],
      canRecruit: false,
      canRemoveMember: false,
      canSetSticky: false,
      canModerateGroup: false,
      canCreateAlbums: false,
      seedId: 'recruit',
      createdAt: new Date(),
      updatedAt: new Date(),
    }
    assert.equal(
      actorMayCreateGroupAlbum({
        categoryKind: 'team',
        rankCount: 6,
        membership: {
          id: 'm2',
          groupId: 'g1',
          userId: 'bob',
          role: 'member',
          status: 'active',
          invitedByUserId: null,
          rankId: recruitRank.id,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        rank: recruitRank,
      }),
      false,
    )
    const refused = decideCreateAlbum({
      title: 'Squad gallery',
      ownerType: 'group',
      ownerId: 'g1',
      createdByUserId: 'bob',
      isGroupMember: true,
      canCreateGroupAlbum: false,
    })
    assert.deepEqual(refused, { ok: false, reason: 'not_allowed' })
  })

  it('hides a member album from a blocked viewer (blocked-user case)', () => {
    const albums = mem()
    const created = albums.create({
      title: 'Private gallery',
      ownerType: 'user',
      ownerId: 'alice',
      createdByUserId: 'alice',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    const friend = interactOk()
    assert.equal(canInteract('bob', 'alice', friend), true)
    assert.equal(
      canViewAlbum(created.album, {
        viewerUserId: 'bob',
        interact: friend,
        areFriends: true,
      }),
      true,
    )

    const blocked = interactOk({ isBlocked: true })
    assert.equal(canInteract('carol', 'alice', blocked), false)
    assert.equal(
      canViewAlbum(created.album, {
        viewerUserId: 'carol',
        interact: blocked,
        areFriends: true,
      }),
      false,
    )
  })

  it('lets a friend open a member album and its photo (success path)', () => {
    const albums = mem()
    const created = albums.create({
      title: 'Trip photos',
      ownerType: 'user',
      ownerId: 'alice',
      createdByUserId: 'alice',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    const added = albums.addItem({
      albumId: created.album.id,
      mediaId: 'img-1',
      actorUserId: 'alice',
    })
    assert.equal(added.ok, true)

    assert.equal(
      albums.canView(created.album.id, {
        viewerUserId: 'bob',
        interact: interactOk(),
        areFriends: true,
      }),
      true,
    )
    const level = albumOwnerMediaAccess('user', 'alice')
    assert.equal(level.audience, 'friends')
    assert.equal(
      canViewBoundMedia(
        { authorUserId: 'alice', audience: level.audience, groupId: level.groupId },
        photoCtx({ viewerUserId: 'bob', areFriends: true }),
      ),
      true,
    )
  })

  it('denies a non-friend the member album and its photo (failure path)', () => {
    const albums = mem()
    const created = albums.create({
      title: 'Trip photos',
      ownerType: 'user',
      ownerId: 'alice',
      createdByUserId: 'alice',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return

    assert.equal(canInteract('erin', 'alice', interactOk()), true)
    assert.equal(
      albums.canView(created.album.id, {
        viewerUserId: 'erin',
        interact: interactOk(),
        areFriends: false,
      }),
      false,
    )
    const level = albumOwnerMediaAccess('user', 'alice')
    assert.equal(
      canViewBoundMedia(
        { authorUserId: 'alice', audience: level.audience, groupId: level.groupId },
        photoCtx({ viewerUserId: 'erin', areFriends: false }),
      ),
      false,
    )
  })

  it('lets the owner remove an item and delete the album (success path)', () => {
    const albums = mem()
    const created = albums.create({
      title: 'Trip photos',
      ownerType: 'user',
      ownerId: 'alice',
      createdByUserId: 'alice',
      coverMediaId: 'img-1',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    const added = albums.addItem({
      albumId: created.album.id,
      mediaId: 'img-1',
      actorUserId: 'alice',
    })
    assert.equal(added.ok, true)
    if (!added.ok) return

    const removed = albums.removeItem({
      albumId: created.album.id,
      mediaId: 'img-1',
      actorUserId: 'alice',
    })
    assert.equal(removed.ok, true)
    assert.equal(albums.listItems(created.album.id).length, 0)
    assert.equal(albums.getAlbum(created.album.id)?.coverMediaId, null)

    const again = albums.addItem({
      albumId: created.album.id,
      mediaId: 'img-2',
      actorUserId: 'alice',
    })
    assert.equal(again.ok, true)
    const deleted = albums.deleteAlbum({
      albumId: created.album.id,
      actorUserId: 'alice',
    })
    assert.equal(deleted.ok, true)
    assert.equal(albums.getAlbum(created.album.id), null)
    assert.equal(albums.listItems(created.album.id).length, 0)
  })

  it('refuses a non-owner remove and delete (failure path)', () => {
    const albums = mem()
    const created = albums.create({
      title: 'Trip photos',
      ownerType: 'user',
      ownerId: 'alice',
      createdByUserId: 'alice',
    })
    assert.equal(created.ok, true)
    if (!created.ok) return
    const added = albums.addItem({
      albumId: created.album.id,
      mediaId: 'img-1',
      actorUserId: 'alice',
    })
    assert.equal(added.ok, true)
    if (!added.ok) return

    assert.deepEqual(
      decideRemoveAlbumItem(created.album, added.item, {
        albumId: created.album.id,
        mediaId: 'img-1',
        actorUserId: 'bob',
      }),
      { ok: false, reason: 'not_allowed' },
    )
    assert.deepEqual(
      albums.removeItem({
        albumId: created.album.id,
        mediaId: 'img-1',
        actorUserId: 'bob',
      }),
      { ok: false, reason: 'not_allowed' },
    )
    assert.equal(albums.listItems(created.album.id).length, 1)

    assert.deepEqual(
      decideDeleteAlbum(created.album, {
        albumId: created.album.id,
        actorUserId: 'bob',
      }),
      { ok: false, reason: 'not_allowed' },
    )
    assert.deepEqual(
      albums.deleteAlbum({
        albumId: created.album.id,
        actorUserId: 'bob',
      }),
      { ok: false, reason: 'not_allowed' },
    )
    assert.equal(albums.getAlbum(created.album.id)?.id, created.album.id)
  })
})

describe('group wall cover and album uploads stay closed', () => {
  const here = dirname(fileURLToPath(import.meta.url))

  it('hides the empty group cover and keeps album upload behind a closed panel', () => {
    const header = readFileSync(join(here, 'public/SocialGroupHeader.tsx'), 'utf8')
    const page = readFileSync(join(here, 'public/SocialGroupPage.tsx'), 'utf8')
    const list = readFileSync(join(here, 'public/AlbumActions.tsx'), 'utf8')
    assert.match(header, /showEmptyPreview=\{false\}/)
    assert.match(page, /<details className="sf-social-album-upload">/)
    assert.match(page, /collapseUploads/)
    assert.match(list, /collapseUploads \?/)
  })

  it('fails when the group wall still mounts an open create-album form', () => {
    const page = readFileSync(join(here, 'public/SocialGroupPage.tsx'), 'utf8')
    assert.equal(
      page.includes('{canCreateAlbum ? (\n                    <CreateAlbumForm ownerType="group"'),
      false,
    )
    const header = readFileSync(join(here, 'public/SocialGroupHeader.tsx'), 'utf8')
    assert.equal(header.includes('showEmptyPreview={false}'), true)
  })
})
