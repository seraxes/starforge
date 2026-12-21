import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { parseVideoInput, richMediaVideoBind, videoEmbedSrc } from './nodes/video'

describe('parseVideoInput', () => {
  it('parses YouTube watch URL', () => {
    const r = parseVideoInput('https://www.youtube.com/watch?v=dQw4w9wgXcQ')
    assert.deepEqual(r, { provider: 'youtube', videoId: 'dQw4w9wgXcQ' })
  })

  it('parses youtu.be short URL', () => {
    const r = parseVideoInput('https://youtu.be/dQw4w9wgXcQ')
    assert.deepEqual(r, { provider: 'youtube', videoId: 'dQw4w9wgXcQ' })
  })

  it('parses Vimeo URL', () => {
    const r = parseVideoInput('https://vimeo.com/123456789')
    assert.deepEqual(r, { provider: 'vimeo', videoId: '123456789' })
  })
})

describe('videoEmbedSrc', () => {
  it('builds nocookie YouTube embed', () => {
    assert.equal(
      videoEmbedSrc('youtube', 'abc'),
      'https://www.youtube-nocookie.com/embed/abc',
    )
  })
})

describe('richMediaVideoBind', () => {
  it('success: a Media video mediaId plays through the gated player URLs', () => {
    const bind = richMediaVideoBind('vid-1', '/api/media/file/private/clip.mp4')
    assert.deepEqual(bind, {
      mediaId: 'vid-1',
      src: '/api/media/vid-1',
      poster: '/api/media/vid-1?variant=thumbnail',
    })
  })

  it('failure: a missing mediaId does not leak a private object URL', () => {
    assert.equal(richMediaVideoBind('', '/api/media/file/private/clip.mp4'), null)
    assert.equal(richMediaVideoBind(undefined, 'https://cdn.example/secret.mp4'), null)
    assert.equal(richMediaVideoBind('   ', '/media/clip.mp4'), null)
  })

  it('failure: a gated mediaId stays on /api/media and ignores the stored object URL', () => {
    const bind = richMediaVideoBind('gated-9', '/api/media/file/chat/secret.mp4')
    assert.ok(bind)
    assert.equal(bind?.src, '/api/media/gated-9')
    assert.equal(bind?.poster, '/api/media/gated-9?variant=thumbnail')
    assert.doesNotMatch(bind?.src || '', /\/api\/media\/file\//)
    assert.doesNotMatch(bind?.poster || '', /\/api\/media\/file\//)
    assert.doesNotMatch(JSON.stringify(bind), /secret\.mp4/)
  })
})
