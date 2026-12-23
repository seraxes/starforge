import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  canViewBoundMedia,
  decideSocialBoundMediaServe,
  guestCanViewBoundMedia,
  isVisiblePublicPostBind,
  mediaBindIsRestricted,
  mediaAccessLevelFromFacts,
  pickSocialMediaServeOwner,
  storyMediaAccess,
  type BoundMediaOwner,
  type CanViewPostContext,
} from './posts'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8')
}

function baseCtx(overrides: Partial<CanViewPostContext> = {}): CanViewPostContext {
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

describe('canViewBoundMedia (serve)', () => {
  it('allows a public bind for any viewer (success path)', () => {
    const owning: BoundMediaOwner = {
      authorUserId: 'alice',
      audience: 'public',
    }
    const level = mediaAccessLevelFromFacts({
      binds: [{ audience: 'public' }],
    })
    assert.equal(level.audience, 'public')
    assert.equal(mediaBindIsRestricted(level), false)
    assert.equal(canViewBoundMedia(owning, baseCtx({ viewerUserId: null })), true)
    assert.equal(canViewBoundMedia(owning, baseCtx({ viewerUserId: 'carol' })), true)
  })

  it('allows a friends-only bind for a viewer who can see that post (success path)', () => {
    const owning: BoundMediaOwner = {
      authorUserId: 'alice',
      audience: 'friends',
    }
    assert.equal(
      canViewBoundMedia(
        owning,
        baseCtx({ viewerUserId: 'bob', areFriends: true }),
      ),
      true,
    )
    assert.equal(
      canViewBoundMedia(owning, baseCtx({ viewerUserId: 'alice' })),
      true,
    )
  })

  it('denies a friends-only bind for a stranger (failure path)', () => {
    const owning: BoundMediaOwner = {
      authorUserId: 'alice',
      audience: 'friends',
    }
    const level = mediaAccessLevelFromFacts({
      binds: [{ audience: 'friends' }],
    })
    assert.equal(mediaBindIsRestricted(level), true)
    assert.equal(
      canViewBoundMedia(
        owning,
        baseCtx({ viewerUserId: 'stranger', areFriends: false }),
      ),
      false,
    )
    assert.equal(
      canViewBoundMedia(owning, baseCtx({ viewerUserId: null })),
      false,
    )
  })

  it('denies a stranger a non-public video bind (failure path)', () => {
    const owning: BoundMediaOwner = {
      authorUserId: 'alice',
      audience: 'friends',
    }
    const level = mediaAccessLevelFromFacts({
      binds: [{ audience: 'friends' }],
    })
    assert.equal(mediaBindIsRestricted(level), true)
    assert.equal(
      canViewBoundMedia(
        owning,
        baseCtx({ viewerUserId: 'stranger', areFriends: false }),
      ),
      false,
    )
    assert.equal(
      canViewBoundMedia(owning, baseCtx({ viewerUserId: 'alice' })),
      true,
    )
  })

  it('denies an only_me bind for anyone except the author (failure path)', () => {
    const owning: BoundMediaOwner = {
      authorUserId: 'alice',
      audience: 'only_me',
    }
    assert.equal(
      canViewBoundMedia(owning, baseCtx({ viewerUserId: 'alice' })),
      true,
    )
    assert.equal(
      canViewBoundMedia(
        owning,
        baseCtx({ viewerUserId: 'bob', areFriends: true }),
      ),
      false,
    )
    assert.equal(
      canViewBoundMedia(owning, baseCtx({ viewerUserId: null })),
      false,
    )
  })

  it('denies a public bind for guests when lockdown forces guestCanReadPublic false (failure path)', () => {
    const owning: BoundMediaOwner = {
      authorUserId: 'alice',
      audience: 'public',
    }
    assert.equal(
      canViewBoundMedia(
        owning,
        baseCtx({ viewerUserId: null, guestCanReadPublic: false }),
      ),
      false,
    )
    assert.equal(
      canViewBoundMedia(
        owning,
        baseCtx({ viewerUserId: 'carol', guestCanReadPublic: false }),
      ),
      true,
    )
  })

  it('allows the author and a group moderator to read a group-held bind (success path)', () => {
    const owning: BoundMediaOwner = {
      authorUserId: 'alice',
      audience: 'group',
      groupId: 'g1',
      groupHold: true,
    }
    assert.equal(
      canViewBoundMedia(owning, baseCtx({ viewerUserId: 'alice', isGroupMember: true })),
      true,
    )
    assert.equal(
      canViewBoundMedia(
        owning,
        baseCtx({
          viewerUserId: 'bob',
          isGroupMember: true,
          isGroupModerator: true,
        }),
      ),
      true,
    )
  })

  it('denies another member a group-held bind (failure path)', () => {
    const owning: BoundMediaOwner = {
      authorUserId: 'alice',
      audience: 'group',
      groupId: 'g1',
      groupHold: true,
    }
    assert.equal(
      canViewBoundMedia(
        owning,
        baseCtx({ viewerUserId: 'bob', isGroupMember: true }),
      ),
      false,
    )
  })
})

describe('mediaBindIsRestricted (A7 cache)', () => {
  it('marks a visible public bind unrestricted (success path)', () => {
    assert.equal(
      mediaBindIsRestricted({ audience: 'public', groupId: null }),
      false,
    )
    assert.equal(
      guestCanViewBoundMedia({ authorUserId: 'alice', audience: 'public' }),
      true,
    )
  })

  it('marks held, hidden, and page-only binds restricted (failure path)', () => {
    assert.equal(
      mediaBindIsRestricted({
        audience: 'public',
        pendingReview: true,
      }),
      true,
    )
    assert.equal(
      mediaBindIsRestricted({
        audience: 'public',
        staffHidden: true,
      }),
      true,
    )
    assert.equal(
      mediaBindIsRestricted({
        audience: 'group',
        groupId: 'g1',
        groupHold: true,
      }),
      true,
    )
    assert.equal(
      mediaBindIsRestricted({
        audience: 'public',
        pageId: 'p1',
      }),
      true,
    )
    assert.equal(
      guestCanViewBoundMedia({
        authorUserId: 'alice',
        audience: 'public',
        pendingReview: true,
      }),
      false,
    )
    assert.equal(
      guestCanViewBoundMedia(
        { authorUserId: 'alice', audience: 'public', pageId: 'p1' },
      ),
      false,
    )
  })
})

describe('story file audience (D5 stories)', () => {
  const storyBind: BoundMediaOwner = {
    authorUserId: 'alice',
    audience: storyMediaAccess().audience,
  }

  it('lets a friend load a story file (success path)', () => {
    assert.equal(storyMediaAccess().audience, 'friends')
    assert.equal(
      canViewBoundMedia(
        storyBind,
        baseCtx({ viewerUserId: 'bob', areFriends: true }),
      ),
      true,
    )
    assert.deepEqual(
      decideSocialBoundMediaServe({
        socialEnabled: true,
        binds: [storyBind],
        ctx: baseCtx({ viewerUserId: 'bob', areFriends: true }),
      }),
      { allow: true, restricted: true },
    )
  })

  it('denies a non-friend the story file (failure path)', () => {
    assert.equal(
      canViewBoundMedia(
        storyBind,
        baseCtx({ viewerUserId: 'carol', areFriends: false }),
      ),
      false,
    )
    assert.deepEqual(
      decideSocialBoundMediaServe({
        socialEnabled: true,
        binds: [storyBind],
        ctx: baseCtx({ viewerUserId: 'carol', areFriends: false }),
      }),
      { allow: false },
    )
  })
})

describe('pickSocialMediaServeOwner (D6 reuse)', () => {
  const publicPost: BoundMediaOwner = {
    authorUserId: 'alice',
    audience: 'public',
  }
  const album: BoundMediaOwner = {
    authorUserId: 'alice',
    audience: 'friends',
  }

  it('keeps a public-post photo public when the same file is in an album (success path)', () => {
    const owning = pickSocialMediaServeOwner([album, publicPost])
    assert.equal(owning?.audience, 'public')
    assert.equal(isVisiblePublicPostBind(publicPost), true)
    const decision = decideSocialBoundMediaServe({
      socialEnabled: true,
      binds: [album, publicPost],
      ctx: baseCtx({ viewerUserId: null }),
    })
    assert.deepEqual(decision, { allow: true, restricted: false })
  })

  it('keeps a public-post photo public when the same file is in a story (success path)', () => {
    const story: BoundMediaOwner = {
      authorUserId: 'alice',
      audience: storyMediaAccess().audience,
    }
    const owning = pickSocialMediaServeOwner([story, publicPost])
    assert.equal(owning?.audience, 'public')
    const decision = decideSocialBoundMediaServe({
      socialEnabled: true,
      binds: [story, publicPost],
      ctx: baseCtx({ viewerUserId: null }),
    })
    assert.deepEqual(decision, { allow: true, restricted: false })
  })

  it('falls back to the narrower album bind after the public post is hidden (failure path)', () => {
    const hiddenPublic: BoundMediaOwner = {
      ...publicPost,
      staffHidden: true,
    }
    const owning = pickSocialMediaServeOwner([album, hiddenPublic])
    assert.equal(owning?.audience, 'friends')
    const decision = decideSocialBoundMediaServe({
      socialEnabled: true,
      binds: [album, hiddenPublic],
      ctx: baseCtx({ viewerUserId: 'stranger', areFriends: false }),
    })
    assert.deepEqual(decision, { allow: false })
  })
})

describe('decideSocialBoundMediaServe (A1 Social off / restricted)', () => {
  it('allows unbound files and a visible public post when Social is off (success path)', () => {
    assert.deepEqual(
      decideSocialBoundMediaServe({
        socialEnabled: false,
        binds: [],
        ctx: baseCtx({ viewerUserId: null }),
      }),
      { allow: true, restricted: false },
    )
    assert.deepEqual(
      decideSocialBoundMediaServe({
        socialEnabled: false,
        binds: [{ authorUserId: 'alice', audience: 'public' }],
        ctx: baseCtx({ viewerUserId: null }),
      }),
      { allow: true, restricted: false },
    )
  })

  it('denies private Social binds for a stranger when Social is off (failure path)', () => {
    for (const bind of [
      { authorUserId: 'alice', audience: 'friends' as const },
      { authorUserId: 'alice', audience: 'only_me' as const },
      { authorUserId: 'alice', audience: 'friends' as const },
      {
        authorUserId: 'alice',
        audience: 'group' as const,
        groupId: 'g1',
      },
    ]) {
      assert.deepEqual(
        decideSocialBoundMediaServe({
          socialEnabled: false,
          binds: [bind],
          ctx: baseCtx({ viewerUserId: 'stranger' }),
        }),
        { allow: false },
      )
    }
  })

  it('lets a friend read a friends-only bind as restricted when Social is on (success path)', () => {
    assert.deepEqual(
      decideSocialBoundMediaServe({
        socialEnabled: true,
        binds: [{ authorUserId: 'alice', audience: 'friends' }],
        ctx: baseCtx({ viewerUserId: 'bob', areFriends: true }),
      }),
      { allow: true, restricted: true },
    )
  })

  it('marks a held public bind restricted for a viewer who may read it (success path)', () => {
    const held: BoundMediaOwner = {
      authorUserId: 'alice',
      audience: 'public',
      pendingReview: true,
    }
    assert.equal(
      canViewBoundMedia(held, baseCtx({ viewerUserId: 'alice' })),
      true,
    )
    assert.deepEqual(
      decideSocialBoundMediaServe({
        socialEnabled: true,
        binds: [held],
        ctx: baseCtx({ viewerUserId: 'alice' }),
      }),
      { allow: true, restricted: true },
    )
  })
})

describe('Social media serve store and host gate', () => {
  it('looks up binds before the Social-off check and fails closed on settings errors', () => {
    const store = read('packages/module-social/src/media-serve-store.ts')
    const decideAt = store.indexOf('export async function decideSocialMediaServeAccess')
    const body = store.slice(decideAt)
    const listAt = body.indexOf('listSocialMediaBinds')
    const enabledAt = body.indexOf('isCatalogModuleEnabled')
    assert.ok(decideAt > 0 && listAt > 0 && enabledAt > listAt)
    assert.match(body, /if \(binds\.length === 0\)/)
    assert.equal(
      body.includes('return { allow: true, restricted: false }\n    }\n  } catch {\n    return { allow: true, restricted: false }'),
      false,
    )
    assert.match(store, /catch \{\s*return \{ allow: false \}/)
    assert.equal(store.includes('guestCanReadPublic = true'), false)
    assert.match(store, /pickSocialMediaServeOwner/)
    assert.match(store, /decideSocialBoundMediaServe/)
  })

  it('denies a thrown gate and a missing door on a Social upload; Chat stays first', () => {
    const gate = read('src/app/api/media/social-serve-gate.ts')
    const chatGate = read('src/app/api/media/chat-serve-gate.ts')
    const idRoute = read('src/app/api/media/[id]/route.ts')
    const fileRoute = read('src/app/api/media/file/[...key]/route.ts')
    assert.match(gate, /loadModuleDoor\('media-api-server'\)/)
    assert.match(gate, /findMediaOwnerByMediaId/)
    assert.match(gate, /social-post/)
    assert.match(gate, /social-story/)
    assert.match(gate, /social-album-cover/)
    assert.match(gate, /social-album-item/)
    assert.match(gate, /social-group-cover/)
    assert.match(gate, /social-group-document/)
    assert.match(gate, /social-page-avatar/)
    assert.match(gate, /social-page-cover/)
    assert.match(gate, /if \(!decide\) \{\s*return denyWhenSocialUpload/)
    assert.match(gate, /catch \(error\) \{[\s\S]*return \{ allow: false \}/)
    assert.equal(
      gate.includes('return { allow: true, restricted: false }\n    }\n    return await decide'),
      false,
    )
    assert.match(chatGate, /findMediaOwnerByMediaId/)
    for (const route of [idRoute, fileRoute]) {
      const chatAt = route.indexOf('await gateChatMediaServe(')
      const socialAt = route.indexOf('await gateSocialMediaServe(')
      assert.ok(chatAt > 0 && socialAt > chatAt)
    }
  })

  it('records the Social MemberMediaPicker upload contexts used by the missing-door check', () => {
    const composer = read('packages/module-social/src/public/FeedComposer.tsx')
    const story = read('packages/module-social/src/public/StoryActions.tsx')
    const albums = read('packages/module-social/src/public/AlbumActions.tsx')
    const groupDoc = read('packages/module-social/src/public/GroupActions.tsx')
    const groupWizard = read('packages/module-social/src/wizard/group-steps.tsx')
    const pageWizard = read('packages/module-social/src/wizard/page-steps.tsx')
    const pageAvatar = read('packages/module-social/src/public/PageAvatarEditor.tsx')
    const cover = read('packages/module-social/src/public/EntityCoverEditor.tsx')
    assert.match(composer, /context="social-post"/)
    assert.match(story, /context="social-story"/)
    assert.match(albums, /context="social-album-cover"/)
    assert.match(albums, /context="social-album-item"/)
    assert.match(groupDoc, /context="social-group-document"/)
    assert.match(groupWizard, /context="social-group-cover"/)
    assert.match(pageWizard, /context="social-page-avatar"/)
    assert.match(pageWizard, /context="social-page-cover"/)
    assert.match(pageAvatar, /context="social-page-avatar"/)
    assert.match(cover, /social-group-cover/)
    assert.match(cover, /social-page-cover/)
  })
})
