import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { createPostRecord, type MediaResolveResult } from './posts'
import { isShortVideoLayoutCandidate } from './short-video'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8')
}

const library = new Map<string, MediaResolveResult>([
  ['vid-1', { mediaId: 'vid-1', mimeType: 'video/mp4' }],
  ['img-1', { mediaId: 'img-1', mimeType: 'image/jpeg' }],
])

function resolveKnown(mediaId: string): MediaResolveResult | null {
  return library.get(mediaId.trim()) ?? null
}

describe('Social composer video bind', () => {
  it('success: a member post with one owned video is a short-video candidate', () => {
    const created = createPostRecord(
      { authorUserId: 'alice', body: '', mediaIds: ['vid-1'] },
      { resolveMedia: resolveKnown, newId: () => 'post-owned-video' },
    )
    assert.equal(created.ok, true)
    if (!created.ok) return
    assert.equal(created.post.kind, 'media')
    assert.equal(created.post.media.length, 1)
    assert.equal(created.post.media[0]?.mediaId, 'vid-1')
    assert.equal(created.post.media[0]?.mimeType, 'video/mp4')
    assert.equal(isShortVideoLayoutCandidate(created.post), true)

    const composer = read('packages/module-social/src/public/FeedComposer.tsx')
    const stories = read('packages/module-social/src/public/StoryActions.tsx')
    const albums = read('packages/module-social/src/public/AlbumActions.tsx')
    const home = read('packages/module-social/src/public/SocialHomeFeedPage.tsx')
    const member = read('packages/module-social/src/public/SocialMemberFeedPage.tsx')
    assert.match(composer, /acceptVideo=\{allowPostVideo\}/)
    assert.match(composer, /decidePostAttachments/)
    assert.match(stories, /acceptVideo/)
    assert.match(albums, /context="social-album-item"[\s\S]*acceptVideo/)
    assert.match(home, /allowPostVideo=\{pack\.settings\.allowPostVideo\}/)
    assert.match(member, /allowPostVideo=\{pack\.settings\.allowPostVideo\}/)
    assert.equal(composer.includes('ffmpeg'), false)
    assert.equal(composer.includes('/api/media/video'), false)
  })

  it('success: feed theater, stories, and /feed/watch play /api/media/{id}', () => {
    const theater = read('packages/module-social/src/public/FeedPostMedia.tsx')
    const storyScreen = read('packages/module-social/src/public/StoryScreen.tsx')
    const storyTray = read('packages/module-social/src/public/StoryTray.tsx')
    const watch = read('packages/module-social/src/public/ShortVideoLayout.tsx')
    assert.match(theater, /\/api\/media\/\$\{encodeURIComponent\(/)
    assert.match(theater, /<video/)
    assert.match(storyScreen, /src=\{`\/api\/media\/\$\{encodeURIComponent\(current\.mediaId\)\}`\}/)
    assert.match(storyTray, /\/api\/media\/\$\{encodeURIComponent\(mediaId\)\}/)
    assert.match(watch, /\/api\/media\/\$\{encodeURIComponent\(video\.mediaId\)\}/)
    assert.match(watch, /<video/)
  })

  it('failure: image plus video is refused, allowPostVideo false refuses a video bind', () => {
    assert.deepEqual(
      createPostRecord(
        { authorUserId: 'alice', body: 'mix', mediaIds: ['img-1', 'vid-1'] },
        { resolveMedia: resolveKnown },
      ),
      { ok: false, reason: 'invalid_media_mix' },
    )
    assert.deepEqual(
      createPostRecord(
        { authorUserId: 'alice', body: '', mediaIds: ['vid-1'] },
        { resolveMedia: resolveKnown, allowPostVideo: false },
      ),
      { ok: false, reason: 'invalid_media_mix' },
    )
    const composer = read('packages/module-social/src/public/FeedComposer.tsx')
    assert.match(composer, /allowVideo: allowPostVideo/)
  })
})
