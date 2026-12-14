'use client'

import React, { useActionState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

import { saveSocialSettingsAction, type SocialSettingsActionState } from '../actions'
import {
  SOCIAL_COMMENT_LENGTH_LIMIT_MAX,
  SOCIAL_COMMENT_LENGTH_LIMIT_MIN,
  SOCIAL_FEED_PAGE_SIZE_MAX,
  SOCIAL_FEED_PAGE_SIZE_MIN,
  SOCIAL_WRITE_RATE_LIMIT_MAX_MAX,
  SOCIAL_WRITE_RATE_LIMIT_MAX_MIN,
  SOCIAL_WRITE_RATE_LIMIT_WINDOW_SEC_MAX,
  SOCIAL_WRITE_RATE_LIMIT_WINDOW_SEC_MIN,
  type SocialModuleSettings,
} from '../pack-settings'
import { POST_AUDIENCES } from '../posts'
import { SOCIAL_MODULE_ID } from '../ids'
import {
  SOCIAL_CHALLENGE_INVITED_TRIGGER,
  SOCIAL_FRIEND_REQUESTED_TRIGGER,
  SOCIAL_GROUP_ANNOUNCED_TRIGGER,
} from '../triggers'

type Props = {
  settings: SocialModuleSettings
}

const initial: SocialSettingsActionState = {}

const AUDIENCE_LABEL: Record<(typeof POST_AUDIENCES)[number], string> = {
  only_me: 'Only me',
  group: 'Group',
  friends: 'Friends',
  public: 'Public',
}

const MAIL_LINKS = [
  { href: '/admin/email?category=social', label: SOCIAL_FRIEND_REQUESTED_TRIGGER },
  { href: '/admin/email?category=social', label: SOCIAL_GROUP_ANNOUNCED_TRIGGER },
  { href: '/admin/email?category=social', label: SOCIAL_CHALLENGE_INVITED_TRIGGER },
] as const

function SaveButton({ pending }: { pending: boolean }) {
  return (
    <button
      type="submit"
      className="gantry-toolbar-btn gantry-toolbar-btn-save"
      disabled={pending}
    >
      {pending ? 'Saving…' : 'Save settings'}
    </button>
  )
}

export function SocialSettingsForm({ settings }: Props) {
  const router = useRouter()
  const [state, formAction, pending] = useActionState(saveSocialSettingsAction, initial)

  useNotifySavedOnOk(state)

  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state, router])

  return (
    <>
      <form action={formAction}>
        <div className="page-settings-actions" style={{ marginBottom: '1rem' }}>
          <SaveButton pending={pending} />
        </div>

        <div className="admin-settings-mosaic sf-social-settings">
          <section className="page-settings-panel">
            <header className="page-settings-panel-head">
              <h3>Status</h3>
            </header>
            <div className="page-settings-panel-body">
              <p>
                Status: <strong>Enabled</strong>
              </p>
              <p className="settings-hint">
                Read-only. Turn the module on or off under{' '}
                <Link href="/admin/settings">Settings → Modules</Link> ({SOCIAL_MODULE_ID}).
              </p>
              <p>
                <strong>Site lockdown</strong>
              </p>
              <label className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="lockdownEnabled"
                  value="1"
                  defaultChecked={settings.lockdownEnabled}
                  disabled={pending}
                />
                <span>Enable lockdown</span>
              </label>
              <p className="settings-hint">
                Guests cannot browse Social or read public posts and Social-bound media. They
                are sent to login with a return path.
              </p>
              <label className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="allowRegistrationDuringLockdown"
                  value="1"
                  defaultChecked={settings.allowRegistrationDuringLockdown}
                  disabled={pending}
                />
                <span>Allow registrations during lockdown</span>
              </label>
              <p className="settings-hint">
                Social guest CTAs may show Register when this is on and Core registration is
                enabled. Social does not write registration — manage it under{' '}
                <Link href="/admin/settings/auth">Settings → Auth &amp; registration</Link>.
              </p>
              <label className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="guestCanReadPublic"
                  value="1"
                  defaultChecked={settings.guestCanReadPublic}
                  disabled={pending}
                />
                <span>Guest can read public posts</span>
              </label>
              <p className="settings-hint">
                Applies only when lockdown is off. When lockdown is on, guests are denied
                regardless of this switch.
              </p>
            </div>
          </section>

          <section className="page-settings-panel">
            <header className="page-settings-panel-head">
              <h3>Defaults</h3>
            </header>
            <div className="page-settings-panel-body">
              <label className="settings-field">
                <span>Default post audience</span>
                <select
                  name="defaultPostAudience"
                  defaultValue={settings.defaultPostAudience}
                  disabled={pending}
                >
                  {POST_AUDIENCES.map((audience) => (
                    <option key={audience} value={audience}>
                      {AUDIENCE_LABEL[audience]}
                    </option>
                  ))}
                </select>
                <span className="settings-hint">
                  Composer default. Friends, public, only me, or group.
                </span>
              </label>
              <label className="settings-field">
                <span>Feed page size</span>
                <input
                  type="number"
                  name="feedPageSize"
                  min={SOCIAL_FEED_PAGE_SIZE_MIN}
                  max={SOCIAL_FEED_PAGE_SIZE_MAX}
                  step={1}
                  defaultValue={settings.feedPageSize}
                  disabled={pending}
                />
                <span className="settings-hint">Posts per home-feed page. Default 50.</span>
              </label>
              <label className="settings-field">
                <span>Comment length limit</span>
                <input
                  type="number"
                  name="commentLengthLimit"
                  min={SOCIAL_COMMENT_LENGTH_LIMIT_MIN}
                  max={SOCIAL_COMMENT_LENGTH_LIMIT_MAX}
                  step={1}
                  defaultValue={settings.commentLengthLimit}
                  disabled={pending}
                />
                <span className="settings-hint">Max characters per comment. Default 5000.</span>
              </label>
              <label className="settings-field">
                <span>Member write rate limit</span>
                <input
                  type="number"
                  name="writeRateLimitMax"
                  min={SOCIAL_WRITE_RATE_LIMIT_MAX_MIN}
                  max={SOCIAL_WRITE_RATE_LIMIT_MAX_MAX}
                  step={1}
                  defaultValue={settings.writeRateLimitMax}
                  disabled={pending}
                />
                <span className="settings-hint">
                  Max posts, comments, reactions, requests, and other member writes per window.
                  Default 60.
                </span>
              </label>
              <label className="settings-field">
                <span>Write rate-limit window (seconds)</span>
                <input
                  type="number"
                  name="writeRateLimitWindowSec"
                  min={SOCIAL_WRITE_RATE_LIMIT_WINDOW_SEC_MIN}
                  max={SOCIAL_WRITE_RATE_LIMIT_WINDOW_SEC_MAX}
                  step={1}
                  defaultValue={settings.writeRateLimitWindowSec}
                  disabled={pending}
                />
                <span className="settings-hint">Sliding window for the write bucket. Default 60.</span>
              </label>
              <label className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="holdNewPostsForReview"
                  value="1"
                  defaultChecked={settings.holdNewPostsForReview}
                  disabled={pending}
                />
                <span>Hold new posts for staff review</span>
              </label>
              <p className="settings-hint">Default off. When on, new posts start staff-hidden.</p>
              <p className="settings-hint">
                Story lifetime, albums, images per post, and challenge windows live under{' '}
                <Link href="/admin/social/media">Media</Link>.
              </p>
            </div>
          </section>

          <section className="page-settings-panel">
            <header className="page-settings-panel-head">
              <h3>Social menu</h3>
            </header>
            <div className="page-settings-panel-body">
              <label className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="showSocialMenu"
                  value="1"
                  defaultChecked={settings.showSocialMenu}
                  disabled={pending}
                />
                <span>Show Social menu</span>
              </label>
              <label className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="showSocialMenuPrimary"
                  value="1"
                  defaultChecked={settings.showSocialMenuPrimary}
                  disabled={pending}
                />
                <span>Show primary row</span>
              </label>
              <label className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="showSocialMenuSecondary"
                  value="1"
                  defaultChecked={settings.showSocialMenuSecondary}
                  disabled={pending}
                />
                <span>Show secondary row</span>
              </label>
              <p className="settings-hint">
                Public shell under <code>/feed</code>. Off on the master removes both rows.
                Primary is Feed, People, Groups, and Pages. Secondary is Stories, Following,
                Discover, Watch, and Saved. Pages stay reachable by URL. Per-tab switches below
                still gate those routes. Groups and Pages also keep matching switches on their
                admin pages.
              </p>
              <p>
                <strong>Primary</strong>
              </p>
              {(
                [
                  ['allowPeople', 'People', settings.allowPeople],
                  ['allowGroups', 'Groups', settings.allowGroups],
                  ['allowPages', 'Pages', settings.allowPages],
                ] as const
              ).map(([name, label, checked]) => (
                <label key={name} className="settings-field settings-flag">
                  <input
                    type="checkbox"
                    name={name}
                    value="1"
                    defaultChecked={checked}
                    disabled={pending}
                  />
                  <span>{label}</span>
                </label>
              ))}
              <p>
                <strong>Secondary</strong>
              </p>
              {(
                [
                  ['allowDiscover', 'Discover', settings.allowDiscover],
                  ['allowFollowingTab', 'Following', settings.allowFollowingTab],
                  [
                    'allowShortVideoLayout',
                    'Watch (short-video layout)',
                    settings.allowShortVideoLayout,
                  ],
                ] as const
              ).map(([name, label, checked]) => (
                <label key={name} className="settings-field settings-flag">
                  <input
                    type="checkbox"
                    name={name}
                    value="1"
                    defaultChecked={checked}
                    disabled={pending}
                  />
                  <span>{label}</span>
                </label>
              ))}
              <p className="settings-hint">Saved is always shown. It has no pack switch.</p>
            </div>
          </section>

          <section className="page-settings-panel">
            <header className="page-settings-panel-head">
              <h3>Composer and feed</h3>
            </header>
            <div className="page-settings-panel-body">
              <label className="settings-field settings-flag">
                <input
                  key={settings.allowSearch ? 'search-on' : 'search-off'}
                  type="checkbox"
                  name="allowSearch"
                  value="1"
                  defaultChecked={settings.allowSearch}
                  disabled={pending}
                />
                <span>Search</span>
              </label>
              <p className="settings-hint">
                Off hides feed results and the Social search particle. On, place Social
                search in a layout. The field can sit in any section. Results stay on the feed.
              </p>
              {(
                [
                  ['allowText', 'Text posts', settings.allowText],
                  ['allowMedia', 'Media posts', settings.allowMedia],
                  ['allowLink', 'Link posts', settings.allowLink],
                  ['allowShare', 'Share posts', settings.allowShare],
                  ['allowPoll', 'Poll posts', settings.allowPoll],
                  ['allowCheckin', 'Check-in posts', settings.allowCheckin],
                  ['allowChallenge', 'Challenges', settings.allowChallenge],
                  ['allowMentions', 'Mentions', settings.allowMentions],
                  ['allowHashtags', 'Hashtags', settings.allowHashtags],
                  ['allowComments', 'Comments', settings.allowComments],
                ] as const
              ).map(([name, label, checked]) => (
                <label key={name} className="settings-field settings-flag">
                  <input
                    type="checkbox"
                    name={name}
                    value="1"
                    defaultChecked={checked}
                    disabled={pending}
                  />
                  <span>{label}</span>
                </label>
              ))}
              <p className="settings-hint">
                A disabled post kind cannot be created. Public menu tabs live under Social menu.
              </p>
            </div>
          </section>

          <section className="page-settings-panel">
            <header className="page-settings-panel-head">
              <h3>Activity cards</h3>
            </header>
            <div className="page-settings-panel-body">
              <label className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="activityEventPublished"
                  value="1"
                  defaultChecked={settings.activityEventPublished}
                  disabled={pending}
                />
                <span>
                  <code>event.published</code>
                </span>
              </label>
              <label className="settings-field settings-flag">
                <input
                  type="checkbox"
                  name="activityPagePublished"
                  value="1"
                  defaultChecked={settings.activityPagePublished}
                  disabled={pending}
                />
                <span>
                  <code>page.published</code>
                </span>
              </label>
              <p className="settings-hint">
                When a switch is off, that card is not written. Events and Pages publish still
                succeeds.
              </p>
            </div>
          </section>

        </div>

        {state.error ? (
          <p className="admin-inline-error" role="alert">
            {state.error}
          </p>
        ) : null}
        {state.ok && state.message ? (
          <p className="admin-inline-ok" role="status">
            {state.message}
          </p>
        ) : null}

        <div className="page-settings-actions" style={{ marginTop: '1rem' }}>
          <SaveButton pending={pending} />
        </div>
      </form>

      <section className="page-settings-panel" style={{ marginTop: '1.5rem' }}>
        <header className="page-settings-panel-head">
          <h3>Mail</h3>
        </header>
        <div className="page-settings-panel-body">
          <p className="settings-hint">
            Templates and rules stay in Email Manager. This screen does not edit them.
          </p>
          <div className="page-settings-actions">
            {MAIL_LINKS.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
