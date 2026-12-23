import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

import {
  memberHandleFromPathname,
  memberPageShowsComposer,
  memberPageShowsProfile,
} from './member-profile'
import {
  normalizeSocialModuleSettings,
  socialPeopleSettingsFromForm,
} from './pack-settings'

describe('memberHandleFromPathname', () => {
  it('returns the handle for /feed/{handle} and locale-prefixed paths', () => {
    assert.equal(memberHandleFromPathname('/feed/demo'), 'demo')
    assert.equal(memberHandleFromPathname('/en/feed/demo'), 'demo')
  })

  it('returns a reserved handle only on the /feed/u/ route', () => {
    assert.equal(memberHandleFromPathname('/feed/u/people'), 'people')
    assert.equal(memberHandleFromPathname('/en/feed/u/people'), 'people')
  })

  it('returns null for directory, post, group, tag, and non-reserved /u/ paths', () => {
    assert.equal(memberHandleFromPathname('/feed/people'), null)
    assert.equal(memberHandleFromPathname('/feed/u/demo'), null)
    assert.equal(memberHandleFromPathname('/feed/post/abc'), null)
    assert.equal(memberHandleFromPathname('/feed/g/team'), null)
    assert.equal(memberHandleFromPathname('/feed/tag/x'), null)
  })

  it('returns null for empty, bare feed, and bare /feed/u', () => {
    assert.equal(memberHandleFromPathname(''), null)
    assert.equal(memberHandleFromPathname(null), null)
    assert.equal(memberHandleFromPathname('/feed'), null)
    assert.equal(memberHandleFromPathname('/feed/u'), null)
  })

  it('strips query and hash before parsing', () => {
    assert.equal(memberHandleFromPathname('/feed/demo?tab=posts#top'), 'demo')
    assert.equal(memberHandleFromPathname('/en/feed/u/people?x=1'), 'people')
  })

  it('decodes the handle segment', () => {
    assert.equal(memberHandleFromPathname('/feed/demo%20user'), 'demo user')
  })
})

describe('memberPageShowsProfile', () => {
  it('shows the profile when the flag is missing', () => {
    assert.equal(memberPageShowsProfile(undefined), true)
    assert.equal(memberPageShowsProfile(null), true)
    assert.equal(memberPageShowsProfile({}), true)
  })

  it('shows the profile when the flag is true', () => {
    assert.equal(memberPageShowsProfile({ showMemberProfileOnPage: true }), true)
  })

  it('hides the profile when the flag is false', () => {
    assert.equal(memberPageShowsProfile({ showMemberProfileOnPage: false }), false)
  })
})

describe('showMemberProfileOnPage people form (M2)', () => {
  it('stores false when the checkbox is absent, and the page hides the profile', () => {
    const fromForm = socialPeopleSettingsFromForm(new FormData())
    assert.equal(fromForm.showMemberProfileOnPage, false)
    assert.equal(
      memberPageShowsProfile({
        showMemberProfileOnPage: fromForm.showMemberProfileOnPage as boolean,
      }),
      false,
    )
  })

  it('keeps true when the stored value is omitted, and stores true for a posted 1', () => {
    const coerced = normalizeSocialModuleSettings({})
    assert.equal(coerced.showMemberProfileOnPage, true)
    assert.equal(memberPageShowsProfile(coerced), true)

    const form = new FormData()
    form.set('showMemberProfileOnPage', '1')
    const fromForm = socialPeopleSettingsFromForm(form)
    assert.equal(fromForm.showMemberProfileOnPage, true)
    assert.equal(
      memberPageShowsProfile({
        showMemberProfileOnPage: fromForm.showMemberProfileOnPage as boolean,
      }),
      true,
    )
  })
})

const composerOn = {
  allowText: true,
  allowMedia: false,
  allowLink: false,
  allowPoll: false,
  allowCheckin: false,
  allowChallenge: false,
}

const composerOff = {
  allowText: false,
  allowMedia: false,
  allowLink: false,
  allowPoll: false,
  allowCheckin: false,
  allowChallenge: false,
}

describe('memberPageShowsComposer', () => {
  it('lets the owner post when a composer switch is on, with the composer above the stream (success path)', () => {
    assert.equal(
      memberPageShowsComposer({
        sessionUserId: 'alice',
        ownerUserId: 'alice',
        settings: composerOn,
      }),
      true,
    )
    assert.equal(
      memberPageShowsComposer({
        sessionUserId: 'alice',
        ownerUserId: 'alice',
        settings: { ...composerOff, allowMedia: true },
      }),
      true,
    )
    assert.equal(
      memberPageShowsComposer({
        sessionUserId: 'alice',
        ownerUserId: 'alice',
        settings: { ...composerOff, allowChallenge: true },
      }),
      true,
    )

    const page = readFileSync(
      new URL('./public/SocialMemberFeedPage.tsx', import.meta.url),
      'utf8',
    )
    const composerAt = page.indexOf('<FeedComposer')
    const streamAt = page.indexOf('id="sf-member-stream"')
    assert.ok(composerAt >= 0, 'member page mounts FeedComposer')
    assert.ok(streamAt > composerAt, 'FeedComposer sits above #sf-member-stream')
    assert.match(page, /memberPageShowsComposer/)
    assert.match(page, /from '\.\/FeedComposer'/)
  })

  it('hides the composer from a visitor, a guest, or another member’s page (failure path)', () => {
    assert.equal(
      memberPageShowsComposer({
        sessionUserId: 'bob',
        ownerUserId: 'alice',
        settings: composerOn,
      }),
      false,
    )
    assert.equal(
      memberPageShowsComposer({
        sessionUserId: '',
        ownerUserId: 'alice',
        settings: composerOn,
      }),
      false,
    )
    assert.equal(
      memberPageShowsComposer({
        sessionUserId: null,
        ownerUserId: 'alice',
        settings: composerOn,
      }),
      false,
    )
  })

  it('hides the composer when every composer switch is off', () => {
    assert.equal(
      memberPageShowsComposer({
        sessionUserId: 'alice',
        ownerUserId: 'alice',
        settings: composerOff,
      }),
      false,
    )
    assert.equal(
      memberPageShowsComposer({
        sessionUserId: 'alice',
        ownerUserId: 'alice',
        settings: {},
      }),
      false,
    )
  })
})
