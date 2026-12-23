/**
 * Action-level Social member-write limiter. A previously skipping write
 * (save) must consume the shared bucket.
 */

import assert from 'node:assert/strict'
import { beforeEach, describe, it, mock } from 'node:test'

import { clearMemoryRateLimitBuckets, resetRateLimiterForTests } from '@/core/security/rate-limit'

import {
  SOCIAL_WRITE_RATE_LIMITED_MESSAGE,
  clearSocialWriteRateLimitBuckets,
} from './rate-limit'

const MEMBER_ID = 'bob'
const POST_ID = 'post-1'

let saveCalls = 0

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
    getAppSession: async () => ({ user: { id: MEMBER_ID } }),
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

mockNamed('./settings', {
  exports: {
    loadSocialModuleSettings: async () => ({
      settings: {
        writeRateLimitMax: 1,
        writeRateLimitWindowSec: 60,
      },
      source: 'default',
      isFallback: true,
    }),
  },
})

mockNamed('@/modules/media/api.server', {
  exports: {
    memberOwnsMedia: async () => true,
    listPublicStickerAssets: asyncList,
    findMediaById: asyncEmpty,
  },
})

mockNamed('./mentions-tags-saves-store', {
  exports: {
    savePost: async () => {
      saveCalls += 1
      return { ok: true }
    },
    unsavePost: async () => ({ ok: true }),
  },
})

const { savePostAction } = await import('./actions')

function form(entries: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(entries)) data.set(key, value)
  return data
}

describe('social member write rate limit actions', () => {
  beforeEach(() => {
    saveCalls = 0
    clearSocialWriteRateLimitBuckets()
    clearMemoryRateLimitBuckets()
    resetRateLimiterForTests()
  })

  it('lets a save under the cap write (success path)', async () => {
    const result = await savePostAction({}, form({ postId: POST_ID }))
    assert.equal(result.ok, true)
    assert.equal(saveCalls, 1)
  })

  it('refuses a save past the cap and does not write (failure path)', async () => {
    const first = await savePostAction({}, form({ postId: POST_ID }))
    assert.equal(first.ok, true)
    assert.equal(saveCalls, 1)

    const second = await savePostAction({}, form({ postId: POST_ID }))
    assert.equal(second.error, SOCIAL_WRITE_RATE_LIMITED_MESSAGE)
    assert.equal(saveCalls, 1)
  })
})
