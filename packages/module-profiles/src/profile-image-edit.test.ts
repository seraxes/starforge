import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { readProfileImageKind, readProfileImageMediaId } from './profile-image-edit'

describe('profile header image edit', () => {
  it('accepts a cover or avatar id and keeps a cleared image', () => {
    assert.equal(readProfileImageKind('cover'), 'cover')
    assert.equal(readProfileImageKind('avatar'), 'avatar')
    assert.deepEqual(readProfileImageMediaId(' media_1 '), { ok: true, mediaId: 'media_1' })
    assert.deepEqual(readProfileImageMediaId(''), { ok: true, mediaId: '' })
  })

  it('rejects an unknown image kind and a path-like media id', () => {
    assert.equal(readProfileImageKind('bio'), null)
    assert.equal(readProfileImageKind(''), null)
    const bad = readProfileImageMediaId('media/1')
    assert.equal(bad.ok, false)
    if (!bad.ok) assert.match(bad.error, /not valid/)
  })
})
