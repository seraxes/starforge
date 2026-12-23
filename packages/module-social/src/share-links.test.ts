import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { canInteract, type CanInteractContext } from './interact'
import {
  canViewPost,
  createPostRecord,
  decideSetPostAudience,
  type CanViewPostContext,
  type PostRecord,
} from './posts'
import {
  classifyLinkUrl,
  createShareLinkMemory,
  decideCreateLinkPost,
  decideCreateSharePost,
  filterSharePostsForViewer,
  resolveShareCard,
} from './share-links'
import { fetchLinkPreview } from './share-links-store'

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
    areFriends: true,
    isBlocked: false,
    authorHidden: false,
    isGroupMember: false,
    isPageLiker: false,
    isPageAdmin: false,
    canManagePosts: false,
    ...overrides,
  }
}

function publicPost(authorUserId = 'alice'): PostRecord {
  const created = createPostRecord({
    authorUserId,
    body: 'original',
    audience: 'public',
  })
  assert.equal(created.ok, true)
  if (!created.ok) throw new Error('expected post')
  return created.post
}

describe('share and links', () => {
  it('creates a public link and a share of a visible post (success path)', () => {
    const mem = createShareLinkMemory({
      now: () => new Date('2026-11-20T18:00:00.000Z'),
      newId: (() => {
        let n = 0
        return () => `id-${++n}`
      })(),
    })

    const link = mem.createLink({
      authorUserId: 'alice',
      url: 'https://example.com/article',
      body: 'worth a read',
      preview: {
        title: 'Example article',
        description: 'A public page',
        imageUrl: 'https://example.com/og.png',
      },
    })
    assert.equal(link.ok, true)
    if (!link.ok) return
    assert.equal(link.post.kind, 'link')
    assert.equal(link.post.linkUrl, 'https://example.com/article')
    assert.equal(link.post.linkTitle, 'Example article')

    const target = publicPost('alice')
    mem.seed(target)
    const share = mem.createShare({
      authorUserId: 'bob',
      sharedPostId: target.id,
      body: 'passing this along',
      interact: interactOk(),
      canViewTarget: canViewPost(target, viewCtx({ viewerUserId: 'bob' })),
    })
    assert.equal(share.ok, true)
    if (!share.ok) return
    assert.equal(share.post.kind, 'share')
    assert.equal(share.post.sharedPostId, target.id)
    assert.equal(share.post.body, 'passing this along')

    const card = mem.resolveShare(share.post.id, viewCtx({ viewerUserId: 'carol' }))
    assert.ok(card)
    assert.equal(card!.targetOmitted, false)
    assert.equal(card!.target?.id, target.id)
  })

  it('refuses a private address (failure path)', () => {
    assert.deepEqual(classifyLinkUrl('http://127.0.0.1/admin'), {
      ok: false,
      reason: 'private_address',
    })
    assert.deepEqual(classifyLinkUrl('http://10.0.0.5/secret'), {
      ok: false,
      reason: 'private_address',
    })
    assert.deepEqual(classifyLinkUrl('http://192.168.1.1/'), {
      ok: false,
      reason: 'private_address',
    })
    assert.deepEqual(classifyLinkUrl('http://localhost/internal'), {
      ok: false,
      reason: 'private_address',
    })
    assert.deepEqual(classifyLinkUrl('http://[::1]/'), {
      ok: false,
      reason: 'private_address',
    })

    const refused = decideCreateLinkPost({
      authorUserId: 'alice',
      url: 'http://169.254.169.254/latest/meta-data/',
    })
    assert.deepEqual(refused, { ok: false, reason: 'private_address' })
  })

  it('refuses sharing a challenge post', () => {
    const challenge: PostRecord = {
      ...publicPost('alice'),
      id: 'challenge-post',
      kind: 'challenge',
      body: 'contest',
    }
    const refused = decideCreateSharePost(challenge, {
      authorUserId: 'bob',
      sharedPostId: challenge.id,
      interact: interactOk(),
      canViewTarget: true,
    })
    assert.deepEqual(refused, { ok: false, reason: 'share_forbidden' })
  })

  it('omits a target canViewPost denies', () => {
    const target = publicPost('alice')
    const onlyMe: PostRecord = { ...target, id: 'only-me', audience: 'only_me' }
    const share: PostRecord = {
      ...publicPost('bob'),
      id: 'share-1',
      kind: 'share',
      body: 'look',
      sharedPostId: onlyMe.id,
      linkUrl: null,
      linkTitle: null,
      linkDescription: null,
      linkImageUrl: null,
    }

    const denied = viewCtx({
      viewerUserId: 'carol',
      areFriends: false,
    })
    assert.equal(canViewPost(onlyMe, denied), false)
    const card = resolveShareCard(share, onlyMe, denied)
    assert.equal(card.targetOmitted, true)
    assert.equal(card.target, null)
    assert.equal(card.share.body, 'look')
  })

  it('refuses a share that widens the original audience (failure path)', () => {
    const friendsOnly: PostRecord = { ...publicPost('alice'), id: 'friends-post', audience: 'friends' }
    const widened = decideCreateSharePost(friendsOnly, {
      authorUserId: 'bob',
      sharedPostId: friendsOnly.id,
      audience: 'public',
      interact: interactOk(),
      canViewTarget: true,
    })
    assert.deepEqual(widened, { ok: false, reason: 'audience_too_wide' })

    const onlyMe: PostRecord = { ...publicPost('alice'), id: 'only-me-post', audience: 'only_me' }
    const leaked = decideCreateSharePost(onlyMe, {
      authorUserId: 'alice',
      sharedPostId: onlyMe.id,
      audience: 'friends',
      interact: interactOk(),
      canViewTarget: true,
    })
    assert.deepEqual(leaked, { ok: false, reason: 'audience_too_wide' })
  })

  it('lets the author change who can see their post (success path)', () => {
    const post = publicPost('alice')
    const changed = decideSetPostAudience(post, {
      actorUserId: 'alice',
      postId: post.id,
      audience: 'public',
    })
    assert.equal(changed.ok, true)
    if (!changed.ok) return
    assert.equal(changed.post.audience, 'public')
    assert.equal(changed.post.editedAt, null)

    const stranger = decideSetPostAudience(post, {
      actorUserId: 'bob',
      postId: post.id,
      audience: 'public',
    })
    assert.deepEqual(stranger, { ok: false, reason: 'not_author' })

    const staff = decideSetPostAudience(
      post,
      { actorUserId: 'bob', postId: post.id, audience: 'only_me' },
      { canManagePosts: true },
    )
    assert.equal(staff.ok, true)
    if (!staff.ok) return
    assert.equal(staff.post.audience, 'only_me')
  })

  it('allows a share into the same or a narrower audience (success path)', () => {
    const target = publicPost('alice')
    const shared = decideCreateSharePost(target, {
      authorUserId: 'bob',
      sharedPostId: target.id,
      audience: 'friends',
      interact: interactOk(),
      canViewTarget: true,
    })
    assert.equal(shared.ok, true)
    if (!shared.ok) return
    assert.equal(shared.post.audience, 'friends')
  })

  it('includes the original body when the viewer may see the target (success path)', () => {
    const target: PostRecord = {
      ...publicPost('alice'),
      id: 'orig-visible',
      body: 'original morning note',
      media: [
        {
          mediaId: 'photo-1',
          role: 'attachment',
          sortOrder: 0,
          mimeType: 'image/jpeg',
        },
      ],
    }
    const share: PostRecord = {
      ...publicPost('bob'),
      id: 'share-visible',
      kind: 'share',
      body: 'passing this along',
      sharedPostId: target.id,
      linkUrl: null,
      linkTitle: null,
      linkDescription: null,
      linkImageUrl: null,
    }
    const card = resolveShareCard(share, target, viewCtx({ viewerUserId: 'carol' }))
    assert.equal(card.targetOmitted, false)
    assert.ok(card.target)
    assert.equal(card.target.body, 'original morning note')
    assert.equal(card.target.authorUserId, 'alice')
    assert.equal(card.target.media[0]?.mediaId, 'photo-1')
    assert.equal(card.share.body, 'passing this along')
  })

  it('omits the original body when the target is denied or missing (failure path)', () => {
    const secret = 'secret-original-body'
    const target: PostRecord = {
      ...publicPost('alice'),
      id: 'only-me-secret',
      audience: 'only_me',
      body: secret,
      media: [
        {
          mediaId: 'secret-photo',
          role: 'attachment',
          sortOrder: 0,
          mimeType: 'image/jpeg',
        },
      ],
    }
    const share: PostRecord = {
      ...publicPost('bob'),
      id: 'share-secret',
      kind: 'share',
      body: 'look at this',
      sharedPostId: target.id,
      linkUrl: null,
      linkTitle: null,
      linkDescription: null,
      linkImageUrl: null,
    }
    const denied = resolveShareCard(
      share,
      target,
      viewCtx({ viewerUserId: 'carol', areFriends: false }),
    )
    assert.equal(canViewPost(target, viewCtx({ viewerUserId: 'carol', areFriends: false })), false)
    assert.equal(denied.targetOmitted, true)
    assert.equal(denied.target, null)
    assert.equal(denied.share.body, 'look at this')
    const deniedJson = JSON.stringify(denied)
    assert.equal(deniedJson.includes(secret), false)
    assert.equal(deniedJson.includes('secret-photo'), false)

    const missing = resolveShareCard(
      { ...share, id: 'share-missing', sharedPostId: 'gone-post' },
      null,
      viewCtx({ viewerUserId: 'carol' }),
    )
    assert.equal(missing.targetOmitted, true)
    assert.equal(missing.target, null)
    assert.equal(JSON.stringify(missing).includes(secret), false)
    assert.equal(missing.share.body, 'look at this')
  })

  it('refuses a share when canInteract is false (blocked-user case)', () => {
    const target = publicPost('alice')
    const blocked = interactOk({ isBlocked: true })
    assert.equal(canInteract('bob', 'alice', blocked), false)

    const refused = decideCreateSharePost(target, {
      authorUserId: 'bob',
      sharedPostId: target.id,
      interact: blocked,
      canViewTarget: true,
    })
    assert.deepEqual(refused, { ok: false, reason: 'blocked' })

    const hidden = interactOk({ otherHidden: true })
    assert.equal(canInteract('bob', 'alice', hidden), false)
    const refusedHidden = decideCreateSharePost(target, {
      authorUserId: 'bob',
      sharedPostId: target.id,
      interact: hidden,
      canViewTarget: true,
    })
    assert.deepEqual(refusedHidden, { ok: false, reason: 'cannot_interact' })
  })

  it('creates a clean link and share note (success path)', () => {
    const link = decideCreateLinkPost(
      {
        authorUserId: 'alice',
        url: 'https://example.com/article',
        body: 'worth a read',
      },
      { blockedWords: ['spam'] },
    )
    assert.equal(link.ok, true)

    const target = publicPost('alice')
    const share = decideCreateSharePost(
      target,
      {
        authorUserId: 'bob',
        sharedPostId: target.id,
        body: 'passing this along',
        interact: interactOk(),
        canViewTarget: true,
      },
      { blockedWords: ['spam'] },
    )
    assert.equal(share.ok, true)
  })

  it('refuses a blocked word on link and share create (failure path)', () => {
    const link = decideCreateLinkPost(
      {
        authorUserId: 'alice',
        url: 'https://example.com/article',
        body: 'this is spam',
      },
      { blockedWords: ['spam'] },
    )
    assert.deepEqual(link, { ok: false, reason: 'blocked_word' })

    const target = publicPost('alice')
    const share = decideCreateSharePost(
      target,
      {
        authorUserId: 'bob',
        sharedPostId: target.id,
        body: 'please spam this',
        interact: interactOk(),
        canViewTarget: true,
      },
      { blockedWords: ['spam'] },
    )
    assert.deepEqual(share, { ok: false, reason: 'blocked_word' })
  })

  it('refuses a banned actor on link and share create (failure path)', () => {
    const bannedAt = new Date('2026-12-01T00:00:00.000Z')
    const link = decideCreateLinkPost({
      authorUserId: 'alice',
      url: 'https://example.com/article',
      body: 'worth a read',
      actorBannedAt: bannedAt,
    })
    assert.deepEqual(link, { ok: false, reason: 'banned' })

    const target = publicPost('alice')
    const share = decideCreateSharePost(target, {
      authorUserId: 'bob',
      sharedPostId: target.id,
      body: 'passing this along',
      actorBannedAt: bannedAt,
      interact: interactOk({ actorBannedAt: bannedAt }),
      canViewTarget: true,
    })
    assert.deepEqual(share, { ok: false, reason: 'banned' })
  })

  it('returns a preview when the public host stays public (success path)', async () => {
    const lookedUp: string[] = []
    const connected: string[] = []
    const preview = await fetchLinkPreview('https://example.com/article', {
      lookupHostname: async (hostname) => {
        lookedUp.push(hostname)
        assert.equal(hostname, 'example.com')
        return ['93.184.216.34']
      },
      requestHop: async (url, ip) => {
        connected.push(ip)
        assert.equal(url.hostname, 'example.com')
        assert.equal(ip, '93.184.216.34')
        return {
          status: 200,
          location: null,
          contentType: 'text/html; charset=utf-8',
          body: `<html><head>
            <title>Example article</title>
            <meta property="og:description" content="A public page">
            <meta property="og:image" content="https://example.com/og.png">
          </head></html>`,
        }
      },
    })
    assert.deepEqual(preview, {
      title: 'Example article',
      description: 'A public page',
      imageUrl: 'https://example.com/og.png',
    })
    assert.deepEqual(lookedUp, ['example.com'])
    assert.deepEqual(connected, ['93.184.216.34'])
  })

  it('refuses a redirect to a private address (failure path)', async () => {
    const connectedHosts: string[] = []
    const preview = await fetchLinkPreview('https://example.com/out', {
      lookupHostname: async (hostname) => {
        assert.equal(hostname, 'example.com')
        return ['93.184.216.34']
      },
      requestHop: async (url, ip) => {
        connectedHosts.push(url.hostname)
        if (url.hostname === 'example.com') {
          assert.equal(ip, '93.184.216.34')
          return {
            status: 302,
            location: 'http://127.0.0.1/secret',
            contentType: 'text/plain',
            body: '',
          }
        }
        throw new Error('must not fetch a private redirect target')
      },
    })
    assert.deepEqual(preview, {
      title: null,
      description: null,
      imageUrl: null,
    })
    assert.deepEqual(connectedHosts, ['example.com'])
  })

  it('refuses a hostname that resolves to a private IP (failure path)', async () => {
    let requested = 0
    const preview = await fetchLinkPreview('https://preview.example/internal', {
      lookupHostname: async (hostname) => {
        assert.equal(hostname, 'preview.example')
        return ['10.0.0.5']
      },
      requestHop: async () => {
        requested += 1
        throw new Error('must not connect to a private resolved address')
      },
    })
    assert.deepEqual(preview, {
      title: null,
      description: null,
      imageUrl: null,
    })
    assert.equal(requested, 0)
  })
})

function shareOf(
  target: PostRecord,
  overrides: Partial<PostRecord> & Pick<PostRecord, 'id' | 'authorUserId' | 'audience'>,
): PostRecord {
  return {
    ...publicPost(overrides.authorUserId),
    kind: 'share',
    body: 'look',
    sharedPostId: target.id,
    ...overrides,
  }
}

describe('share engagement list for a viewer', () => {
  it('keeps a public share for a viewer who can see the original (success path)', () => {
    const target = publicPost('alice')
    const share = shareOf(target, {
      id: 'share-public',
      authorUserId: 'bob',
      audience: 'public',
    })
    assert.equal(canViewPost(target, viewCtx({ viewerUserId: 'carol', areFriends: false })), true)
    const kept = filterSharePostsForViewer([share], () =>
      viewCtx({ viewerUserId: 'carol', areFriends: false }),
    )
    assert.deepEqual(
      kept.map((row) => row.id),
      ['share-public'],
    )
  })

  it('omits a private share from a stranger, and a blocked or hidden sharer (failure path)', () => {
    const target = publicPost('alice')
    const privateShare = shareOf(target, {
      id: 'share-private',
      authorUserId: 'bob',
      audience: 'only_me',
    })
    const blockedShare = shareOf(target, {
      id: 'share-blocked',
      authorUserId: 'erin',
      audience: 'public',
    })
    const hiddenShare = shareOf(target, {
      id: 'share-hidden',
      authorUserId: 'dana',
      audience: 'public',
    })
    const publicShare = shareOf(target, {
      id: 'share-public',
      authorUserId: 'carol',
      audience: 'public',
    })

    const strangerKept = filterSharePostsForViewer(
      [privateShare, publicShare],
      (share) =>
        viewCtx({
          viewerUserId: 'frank',
          areFriends: false,
          isBlocked: false,
          authorHidden: false,
        }),
    )
    assert.deepEqual(
      strangerKept.map((row) => row.id),
      ['share-public'],
    )

    const blockedOrHidden = filterSharePostsForViewer(
      [blockedShare, hiddenShare, publicShare],
      (share) =>
        viewCtx({
          viewerUserId: 'frank',
          areFriends: false,
          isBlocked: share.authorUserId === 'erin',
          authorHidden: share.authorUserId === 'dana',
        }),
    )
    assert.deepEqual(
      blockedOrHidden.map((row) => row.id),
      ['share-public'],
    )
  })
})
