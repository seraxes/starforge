import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { memberAlbumsViewerIsOwner } from '../member-albums'
import { memberHandleFromPathname } from '../member-profile'
import {
  defaultSocialMemberAlbumsConfig,
  readSocialMemberAlbumsConfig,
} from './social-member-albums-config'

describe('readSocialMemberAlbumsConfig', () => {
  it('returns an empty heading for empty config', () => {
    const defaults = defaultSocialMemberAlbumsConfig()
    assert.equal(defaults.heading, '')
    assert.deepEqual(readSocialMemberAlbumsConfig({}), defaults)
    assert.deepEqual(readSocialMemberAlbumsConfig(undefined), defaults)
  })

  it('keeps a valid heading', () => {
    assert.deepEqual(readSocialMemberAlbumsConfig({ heading: 'Photos' }), {
      heading: 'Photos',
    })
  })
})

describe('social-member-albums route member (H4)', () => {
  it('resolves a member path to the handle the page would load', () => {
    assert.equal(memberHandleFromPathname('/feed/demo'), 'demo')
    assert.equal(memberHandleFromPathname('/en/feed/u/people'), 'people')
  })

  it('a non-member path renders nothing — failure', () => {
    assert.equal(memberHandleFromPathname('/feed/people'), null)
    assert.equal(memberHandleFromPathname('/feed/post/abc'), null)
  })
})

describe('memberAlbumsViewerIsOwner (H4)', () => {
  it('owner gets CreateAlbumForm allow on a member path — success', () => {
    assert.equal(memberAlbumsViewerIsOwner('alice', 'alice'), true)
  })

  it('stranger does not get CreateAlbumForm allow', () => {
    assert.equal(memberAlbumsViewerIsOwner('bob', 'alice'), false)
    assert.equal(memberAlbumsViewerIsOwner('', 'alice'), false)
    assert.equal(memberAlbumsViewerIsOwner(null, 'alice'), false)
  })
})
