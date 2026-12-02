import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { decideMemberFriendsList } from '../member-friends'
import { memberHandleFromPathname } from '../member-profile'
import {
  defaultSocialMemberFriendsConfig,
  readSocialMemberFriendsConfig,
} from './social-member-friends-config'

describe('readSocialMemberFriendsConfig', () => {
  it('returns an empty heading for empty config', () => {
    const defaults = defaultSocialMemberFriendsConfig()
    assert.equal(defaults.heading, '')
    assert.deepEqual(readSocialMemberFriendsConfig({}), defaults)
    assert.deepEqual(readSocialMemberFriendsConfig(undefined), defaults)
  })

  it('keeps a valid heading and empty message', () => {
    assert.deepEqual(
      readSocialMemberFriendsConfig({
        heading: 'Friends',
        emptyMessage: 'None yet.',
        limit: 8,
      }),
      {
        heading: 'Friends',
        emptyMessage: 'None yet.',
        limit: 8,
      },
    )
  })
})

describe('social-member-friends route member (H3)', () => {
  it('resolves a member path to the handle the page would load', () => {
    assert.equal(memberHandleFromPathname('/feed/demo'), 'demo')
    assert.equal(memberHandleFromPathname('/en/feed/u/people'), 'people')
  })

  it('returns null for /feed/people', () => {
    assert.equal(memberHandleFromPathname('/feed/people'), null)
  })
})

describe('decideMemberFriendsList (H3)', () => {
  const friendIds = ['bob', 'carol']

  it('member sees their own accepted friend ids — success', () => {
    const decided = decideMemberFriendsList({
      ownerUserId: 'alice',
      viewerUserId: 'alice',
      visibility: 'only_me',
      viewerIsFriend: false,
      blocked: false,
      acceptedFriendIds: friendIds,
    })
    assert.deepEqual(decided, { show: true, friendIds })
  })

  it('only_me and a stranger → empty — failure', () => {
    const decided = decideMemberFriendsList({
      ownerUserId: 'alice',
      viewerUserId: 'stranger',
      visibility: 'only_me',
      viewerIsFriend: false,
      blocked: false,
      acceptedFriendIds: friendIds,
    })
    assert.deepEqual(decided, { show: true, friendIds: [] })
  })

  it('friends visibility shows the list to an accepted friend', () => {
    const decided = decideMemberFriendsList({
      ownerUserId: 'alice',
      viewerUserId: 'bob',
      visibility: 'friends',
      viewerIsFriend: true,
      blocked: false,
      acceptedFriendIds: friendIds,
    })
    assert.deepEqual(decided, { show: true, friendIds })
  })

  it('blocked pair gets nothing', () => {
    const decided = decideMemberFriendsList({
      ownerUserId: 'alice',
      viewerUserId: 'eve',
      visibility: 'friends',
      viewerIsFriend: false,
      blocked: true,
      acceptedFriendIds: friendIds,
    })
    assert.deepEqual(decided, { show: false, friendIds: [] })
  })
})
