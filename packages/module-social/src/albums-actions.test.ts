/**
 * Action-level album writes for group members and page admins.
 * Helpers take named { userId, groupId } / { userId, pageId } fields.
 */

import assert from 'node:assert/strict'
import { beforeEach, describe, it, mock } from 'node:test'

import type { AlbumRecord } from './albums'
import type { GroupCategoryRecord, GroupMemberRecord, GroupRecord } from './groups'
import { clearSocialWriteRateLimitBuckets } from './rate-limit'

const GROUP_ID = 'group-1'
const PAGE_ID = 'page-1'
const MEMBER_ID = 'bob'
const PAGE_ADMIN_ID = 'carol'
const STRANGER_ID = 'dave'
const OWNER_ID = 'alice'
const MEDIA_ID = 'img-1'
const NOW = new Date('2026-12-23T10:00:00.000Z')

let actorUserId = MEMBER_ID
const groupMemberCalls: Array<{ userId: string; groupId: string }> = []
const pageAdminCalls: Array<{ userId: string; pageId: string }> = []
const createAlbumCalls: unknown[] = []
const addAlbumItemCalls: unknown[] = []
const removeAlbumItemCalls: unknown[] = []
const deleteAlbumCalls: unknown[] = []

const groupAlbum: AlbumRecord = {
  id: 'album-group',
  title: 'Squad gallery',
  ownerType: 'group',
  ownerId: GROUP_ID,
  coverMediaId: null,
  createdByUserId: MEMBER_ID,
  extensions: {},
  createdAt: NOW,
  updatedAt: NOW,
}

const pageAlbum: AlbumRecord = {
  id: 'album-page',
  title: 'Brand shots',
  ownerType: 'page',
  ownerId: PAGE_ID,
  coverMediaId: null,
  createdByUserId: PAGE_ADMIN_ID,
  extensions: {},
  createdAt: NOW,
  updatedAt: NOW,
}

const memberAlbum: AlbumRecord = {
  id: 'album-member',
  title: 'Trip photos',
  ownerType: 'user',
  ownerId: OWNER_ID,
  coverMediaId: null,
  createdByUserId: OWNER_ID,
  extensions: {},
  createdAt: NOW,
  updatedAt: NOW,
}

const asyncEmpty = async () => null
const asyncList = async () => []

function mockNamed(specifier: string, options: { exports: Record<string, unknown> }) {
  mock.module(specifier, {
    namedExports: options.exports,
  } as unknown as Parameters<typeof mock.module>[1])
}

mockNamed('@/modules/profiles/api.server', {
  exports: {
    ensureProfile: asyncEmpty,
    listProfileDirectory: asyncList,
    searchPublicPersonas: asyncList,
    ensureProfileFormSeeded: asyncEmpty,
    buildEditorModel: asyncEmpty,
    loadProfilesModuleSettings: asyncEmpty,
    saveProfileAdminAction: asyncEmpty,
    setProfileStatusAction: asyncEmpty,
    PROFILES_ACCOUNT_TABLE_NAMES: [],
    PROFILES_ACCOUNT_REGISTRY: [],
    listRegisteredProfilesAccountTables: () => [],
    listSfProfilesTablesFromSchemaSource: () => [],
    exportOwnProfilesRecordPure: asyncEmpty,
    hideOwnedProfilesContentPure: asyncEmpty,
    purgeOwnProfilesRecordPure: asyncEmpty,
    exportOwnProfilesRecordFromDb: asyncEmpty,
    hideOwnedProfilesContentInDb: asyncEmpty,
    purgeOwnProfilesRecordFromDb: asyncEmpty,
    personaMediaSrc: () => '',
    relationFor: () => 'none',
    isProfilesModuleEnabled: async () => false,
    getPersonas: async () => new Map(),
    getPersona: asyncEmpty,
    getPersonaByHandle: asyncEmpty,
    getAgeYearsForEligibility: asyncEmpty,
    getOwnProfileContact: asyncEmpty,
    exportOwnProfileRecord: asyncEmpty,
    fillMissingProfileContact: asyncEmpty,
    exportOwnProfilesRecord: asyncEmpty,
    hideOwnedProfilesContent: asyncEmpty,
    purgeOwnProfilesRecord: asyncEmpty,
    VISIBILITY_LABELS: {},
    VISIBILITY_SCOPES: [],
    PublicProfile: () => null,
  },
})

mockNamed('./stories-store', {
  exports: {
    findStory: asyncEmpty,
    viewerCanSeeStory: async () => false,
    findStoryView: asyncEmpty,
    createStory: asyncEmpty,
    recordStoryView: asyncEmpty,
    deleteStory: asyncEmpty,
    listActiveStories: asyncList,
    listMyActiveStories: asyncList,
    listStoryTray: asyncList,
    listStoryViewersForAuthor: asyncList,
    applyStorySweepFromDb: asyncEmpty,
  },
})

mockNamed('./api.server', {
  exports: {
    acceptChallenge: asyncEmpty,
    createChallenge: asyncEmpty,
    declineChallenge: asyncEmpty,
    inviteToChallengeNotifying: asyncEmpty,
    submitChallengeEntry: asyncEmpty,
  },
})

mockNamed('@/core/auth/session', {
  exports: {
    getAppSession: async () => ({ user: { id: actorUserId } }),
  },
})

mockNamed('next/headers', {
  exports: {
    headers: async () => new Headers(),
    cookies: async () => ({ get: () => undefined }),
  },
})

mockNamed('./staff-grant', {
  exports: {
    viewerMayModerateSocialContent: async () => false,
  },
})

const { DEFAULT_SITE_SETTINGS } = await import('@/core/settings/defaults')
const { MODULE_IDS } = await import('@/core/settings/module-toggles')
const { isCatalogModuleEnabled } = await import('@/core/settings/module-catalog')
mockNamed('@/core/settings', {
  exports: {
    DEFAULT_SITE_SETTINGS,
    MODULE_IDS,
    isCatalogModuleEnabled,
    getSiteSettings: async () => ({
      ...DEFAULT_SITE_SETTINGS,
      moduleToggles: { 'product:social': true },
    }),
  },
})

mockNamed('@/modules/media/api.server', {
  exports: {
    memberOwnsMedia: async () => true,
    listPublicStickerAssets: asyncList,
    findMediaById: async (mediaId: string) =>
      mediaId === MEDIA_ID ? { id: MEDIA_ID, mimeType: 'image/jpeg' } : null,
  },
})

const groupRecord: GroupRecord = {
  id: GROUP_ID,
  name: 'Night Ops',
  slug: 'night-ops',
  description: '',
  coverMediaId: null,
  categoryId: 'cat-general',
  visibility: 'open',
  ownerUserId: 'alice',
  formDefinitionId: null,
  status: 'active',
  moderation: 'not_moderated',
  ranksSeededAt: null,
  verifiedAt: null,
  extensions: {},
  createdAt: NOW,
  updatedAt: NOW,
}

const memberRecord: GroupMemberRecord = {
  id: 'mem-bob',
  groupId: GROUP_ID,
  userId: MEMBER_ID,
  role: 'member',
  status: 'active',
  invitedByUserId: null,
  rankId: null,
  createdAt: NOW,
  updatedAt: NOW,
}

const categoryRecord: GroupCategoryRecord = {
  id: 'cat-general',
  name: 'General',
  slug: 'general',
  kind: 'general',
  createdAt: NOW,
  updatedAt: NOW,
}

const groupsStore = await import('./groups-store')
mockNamed('./groups-store', {
  exports: {
    ...groupsStore,
    isUserActiveGroupMember: async (input: { userId: string; groupId: string }) => {
      groupMemberCalls.push({ userId: input.userId, groupId: input.groupId })
      return input.userId === MEMBER_ID && input.groupId === GROUP_ID
    },
    findGroup: async (groupId: string) => (groupId === GROUP_ID ? groupRecord : null),
    findGroupMembership: async (groupId: string, userId: string) =>
      groupId === GROUP_ID && userId === MEMBER_ID ? memberRecord : null,
    findGroupCategory: async (categoryId: string) =>
      categoryId === categoryRecord.id ? categoryRecord : null,
    listGroupRanks: async () => [],
    findGroupRank: async () => null,
  },
})

const pagesStore = await import('./pages-store')
mockNamed('./pages-store', {
  exports: {
    ...pagesStore,
    isUserPageAdmin: async (input: { userId: string; pageId: string }) => {
      pageAdminCalls.push({ userId: input.userId, pageId: input.pageId })
      return input.userId === PAGE_ADMIN_ID && input.pageId === PAGE_ID
    },
  },
})

const albumsStore = await import('./albums-store')
mockNamed('./albums-store', {
  exports: {
    ...albumsStore,
    findAlbum: async (albumId: string) => {
      if (albumId === groupAlbum.id) return groupAlbum
      if (albumId === pageAlbum.id) return pageAlbum
      if (albumId === memberAlbum.id) return memberAlbum
      return null
    },
    createAlbum: async (input: {
      title: string
      ownerType: AlbumRecord['ownerType']
      ownerId: string
      createdByUserId: string
    }) => {
      createAlbumCalls.push(input)
      return {
        ok: true as const,
        album: {
          id: 'album-new',
          title: input.title,
          ownerType: input.ownerType,
          ownerId: input.ownerId,
          coverMediaId: null,
          createdByUserId: input.createdByUserId,
          extensions: {},
          createdAt: NOW,
          updatedAt: NOW,
        },
      }
    },
    addAlbumItem: async (input: {
      albumId: string
      mediaId: string
      actorUserId: string
      isGroupMember?: boolean
      isPageAdmin?: boolean
    }) => {
      addAlbumItemCalls.push(input)
      const album =
        input.albumId === groupAlbum.id
          ? groupAlbum
          : input.albumId === pageAlbum.id
            ? pageAlbum
            : null
      if (!album) return { ok: false as const, reason: 'not_found' as const }
      if (album.ownerType === 'group' && input.isGroupMember !== true) {
        return { ok: false as const, reason: 'not_allowed' as const }
      }
      if (album.ownerType === 'page' && input.isPageAdmin !== true) {
        return { ok: false as const, reason: 'not_allowed' as const }
      }
      return {
        ok: true as const,
        item: {
          id: 'item-1',
          albumId: input.albumId,
          mediaId: input.mediaId,
          sortOrder: 0,
          addedByUserId: input.actorUserId,
          createdAt: NOW,
          updatedAt: NOW,
        },
      }
    },
    removeAlbumItem: async (input: {
      albumId: string
      mediaId: string
      actorUserId: string
      staffOverride?: boolean
    }) => {
      removeAlbumItemCalls.push(input)
      const album =
        input.albumId === memberAlbum.id
          ? memberAlbum
          : input.albumId === groupAlbum.id
            ? groupAlbum
            : input.albumId === pageAlbum.id
              ? pageAlbum
              : null
      if (!album) return { ok: false as const, reason: 'not_found' as const }
      if (
        album.ownerType === 'user' &&
        input.actorUserId !== album.ownerId &&
        input.staffOverride !== true
      ) {
        return { ok: false as const, reason: 'not_allowed' as const }
      }
      return {
        ok: true as const,
        item: {
          id: 'item-1',
          albumId: input.albumId,
          mediaId: input.mediaId,
          sortOrder: 0,
          addedByUserId: album.createdByUserId,
          createdAt: NOW,
          updatedAt: NOW,
        },
      }
    },
    deleteAlbum: async (input: {
      albumId: string
      actorUserId: string
      staffOverride?: boolean
    }) => {
      deleteAlbumCalls.push(input)
      const album =
        input.albumId === memberAlbum.id
          ? memberAlbum
          : input.albumId === groupAlbum.id
            ? groupAlbum
            : input.albumId === pageAlbum.id
              ? pageAlbum
              : null
      if (!album) return { ok: false as const, reason: 'not_found' as const }
      if (
        album.ownerType === 'user' &&
        input.actorUserId !== album.ownerId &&
        input.staffOverride !== true
      ) {
        return { ok: false as const, reason: 'not_allowed' as const }
      }
      return { ok: true as const, albumId: album.id }
    },
  },
})

const {
  createAlbumAction,
  addAlbumItemAction,
  removeAlbumItemAction,
  deleteAlbumAction,
} = await import('./actions')

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

describe('group and page album actions', () => {
  beforeEach(() => {
    actorUserId = MEMBER_ID
    groupMemberCalls.length = 0
    pageAdminCalls.length = 0
    createAlbumCalls.length = 0
    addAlbumItemCalls.length = 0
    removeAlbumItemCalls.length = 0
    deleteAlbumCalls.length = 0
    clearSocialWriteRateLimitBuckets()
  })

  it('lets an active group member create a group album (success path)', async () => {
    actorUserId = MEMBER_ID
    const result = await createAlbumAction(
      {},
      form({ title: 'Squad gallery', ownerType: 'group', ownerId: GROUP_ID }),
    )
    assert.equal(result.ok, true)
    assert.deepEqual(groupMemberCalls, [{ userId: MEMBER_ID, groupId: GROUP_ID }])
    assert.equal(createAlbumCalls.length, 1)
  })

  it('lets an active group member add a file to a group album (success path)', async () => {
    actorUserId = MEMBER_ID
    const result = await addAlbumItemAction(
      {},
      form({ albumId: groupAlbum.id, mediaId: MEDIA_ID }),
    )
    assert.equal(result.ok, true)
    assert.deepEqual(groupMemberCalls, [{ userId: MEMBER_ID, groupId: GROUP_ID }])
    assert.equal(addAlbumItemCalls.length, 1)
  })

  it('lets a page admin create a page album (success path)', async () => {
    actorUserId = PAGE_ADMIN_ID
    const result = await createAlbumAction(
      {},
      form({ title: 'Brand shots', ownerType: 'page', ownerId: PAGE_ID }),
    )
    assert.equal(result.ok, true)
    assert.deepEqual(pageAdminCalls, [{ userId: PAGE_ADMIN_ID, pageId: PAGE_ID }])
    assert.equal(createAlbumCalls.length, 1)
  })

  it('lets a page admin add a file to a page album (success path)', async () => {
    actorUserId = PAGE_ADMIN_ID
    const result = await addAlbumItemAction(
      {},
      form({ albumId: pageAlbum.id, mediaId: MEDIA_ID }),
    )
    assert.equal(result.ok, true)
    assert.deepEqual(pageAdminCalls, [{ userId: PAGE_ADMIN_ID, pageId: PAGE_ID }])
    assert.equal(addAlbumItemCalls.length, 1)
  })

  it('refuses a non-member creating or adding to a group album (failure path)', async () => {
    actorUserId = STRANGER_ID
    const created = await createAlbumAction(
      {},
      form({ title: 'Squad gallery', ownerType: 'group', ownerId: GROUP_ID }),
    )
    assert.equal(created.error, 'Join the group to create an album.')
    assert.equal(createAlbumCalls.length, 0)
    assert.deepEqual(groupMemberCalls, [{ userId: STRANGER_ID, groupId: GROUP_ID }])

    groupMemberCalls.length = 0
    const added = await addAlbumItemAction(
      {},
      form({ albumId: groupAlbum.id, mediaId: MEDIA_ID }),
    )
    assert.equal(added.error, 'You cannot add to this album.')
    assert.deepEqual(groupMemberCalls, [{ userId: STRANGER_ID, groupId: GROUP_ID }])
  })

  it('refuses a non-admin creating or adding to a page album (failure path)', async () => {
    actorUserId = STRANGER_ID
    const created = await createAlbumAction(
      {},
      form({ title: 'Brand shots', ownerType: 'page', ownerId: PAGE_ID }),
    )
    assert.equal(created.error, 'Only page admins can create albums.')
    assert.equal(createAlbumCalls.length, 0)
    assert.deepEqual(pageAdminCalls, [{ userId: STRANGER_ID, pageId: PAGE_ID }])

    pageAdminCalls.length = 0
    const added = await addAlbumItemAction(
      {},
      form({ albumId: pageAlbum.id, mediaId: MEDIA_ID }),
    )
    assert.equal(added.error, 'You cannot add to this album.')
    assert.deepEqual(pageAdminCalls, [{ userId: STRANGER_ID, pageId: PAGE_ID }])
  })
})

describe('member album remove actions', () => {
  beforeEach(() => {
    actorUserId = OWNER_ID
    removeAlbumItemCalls.length = 0
    deleteAlbumCalls.length = 0
    clearSocialWriteRateLimitBuckets()
  })

  it('lets the owner remove an item and delete the album (success path)', async () => {
    actorUserId = OWNER_ID
    const removed = await removeAlbumItemAction(
      {},
      form({ albumId: memberAlbum.id, mediaId: MEDIA_ID }),
    )
    assert.equal(removed.ok, true)
    assert.equal(removeAlbumItemCalls.length, 1)

    const deleted = await deleteAlbumAction({}, form({ albumId: memberAlbum.id }))
    assert.equal(deleted.ok, true)
    assert.equal(deleteAlbumCalls.length, 1)
  })

  it('refuses a non-owner remove and delete (failure path)', async () => {
    actorUserId = STRANGER_ID
    const removed = await removeAlbumItemAction(
      {},
      form({ albumId: memberAlbum.id, mediaId: MEDIA_ID }),
    )
    assert.equal(removed.error, 'You cannot change this album.')
    assert.equal(removeAlbumItemCalls.length, 1)

    const deleted = await deleteAlbumAction({}, form({ albumId: memberAlbum.id }))
    assert.equal(deleted.error, 'You cannot delete this album.')
    assert.equal(deleteAlbumCalls.length, 1)
  })
})

describe('groupAlbumWriteFlags', () => {
  beforeEach(() => {
    groupMemberCalls.length = 0
  })

  it('asks membership with the actor as userId (success path)', async () => {
    const flags = await albumsStore.groupAlbumWriteFlags(GROUP_ID, MEMBER_ID)
    assert.equal(flags.isGroupMember, true)
    assert.equal(flags.canCreateGroupAlbum, true)
    assert.deepEqual(groupMemberCalls, [{ userId: MEMBER_ID, groupId: GROUP_ID }])
  })

  it('refuses a non-member and does not treat the group id as the user id (failure path)', async () => {
    const flags = await albumsStore.groupAlbumWriteFlags(GROUP_ID, STRANGER_ID)
    assert.equal(flags.isGroupMember, false)
    assert.equal(flags.canCreateGroupAlbum, false)
    assert.deepEqual(groupMemberCalls, [{ userId: STRANGER_ID, groupId: GROUP_ID }])
  })
})
