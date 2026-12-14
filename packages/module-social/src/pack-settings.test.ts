import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  DEFAULT_SOCIAL_MODULE_SETTINGS,
  SOCIAL_PACK_DISABLED_NOTICE,
  decideSocialPackSettings,
  effectiveGuestCanReadPublic,
  isActivityCardEnabled,
  normalizeSocialModuleSettings,
  socialComposerSettingsFromForm,
  socialGuestMayShowRegister,
  socialLockdownBlocksGuest,
  socialPackAdminPage,
  storyLifetimeMs,
} from './pack-settings'
import { DEFAULT_REACTION_ICONS } from './reactions'
import { STORY_TTL_MS } from './stories'

describe('social pack settings', () => {
  it('accepts a pack settings document (success path)', () => {
    const defaults = decideSocialPackSettings({})
    assert.equal(defaults.ok, true)
    if (!defaults.ok) return
    assert.deepEqual(defaults.settings, DEFAULT_SOCIAL_MODULE_SETTINGS)
    assert.equal(defaults.settings.defaultPostAudience, 'friends')
    assert.equal(defaults.settings.friendListVisibility, 'friends')
    assert.equal(defaults.settings.storyLifetimeHours, 24)
    assert.equal(storyLifetimeMs(defaults.settings.storyLifetimeHours), STORY_TTL_MS)
    assert.equal(socialPackAdminPage(true).mode, 'pack')

    const saved = decideSocialPackSettings({
      defaultPostAudience: 'public',
      friendListVisibility: 'only_me',
      storyLifetimeHours: 48,
      multiChallengeCap: 4,
      activityEventPublished: false,
      activityPagePublished: true,
      enabledReactionKinds: ['love'],
    })
    assert.equal(saved.ok, true)
    if (!saved.ok) return
    assert.equal(saved.settings.defaultPostAudience, 'public')
    assert.equal(saved.settings.friendListVisibility, 'only_me')
    assert.equal(saved.settings.storyLifetimeHours, 48)
    assert.equal(saved.settings.multiChallengeCap, 4)
    assert.equal(saved.settings.activityEventPublished, false)
    assert.equal(saved.settings.activityPagePublished, true)
    assert.deepEqual(saved.settings.enabledReactionKinds, ['like', 'love'])
    assert.deepEqual(saved.settings.reactionIcons, { ...DEFAULT_REACTION_ICONS })
    assert.equal(saved.settings.reactionIconColors.like, '#0866ff')
    assert.equal(saved.settings.reactionIconMediaIds.like, '')
    assert.equal(saved.settings.showReactionLabels, true)
    assert.equal(saved.settings.reactionIconSizePx, 16)
    assert.equal(saved.settings.reactionTrayHoverSizePx, 28)
    assert.equal(saved.settings.reactionTrayHoverEasing, 'ease')
    assert.equal(isActivityCardEnabled('event.published', saved.settings), false)
    assert.equal(isActivityCardEnabled('page.published', saved.settings), true)

    const loaded = normalizeSocialModuleSettings({
      defaultPostAudience: 'group',
      friendListVisibility: 'only_me',
      storyLifetimeHours: 12,
      multiChallengeCap: 3,
      activityEventPublished: true,
      activityPagePublished: false,
      enabledReactionKinds: ['like', 'wow'],
      reactionIcons: { love: 'fa-solid fa-heart-crack' },
    })
    assert.equal(loaded.defaultPostAudience, 'group')
    assert.equal(loaded.storyLifetimeHours, 12)
    assert.deepEqual(loaded.enabledReactionKinds, ['like', 'wow'])
    assert.equal(loaded.reactionIcons.love, 'fa-solid fa-heart-crack')
    assert.equal(loaded.reactionIcons.like, DEFAULT_REACTION_ICONS.like)

    const coercedHover = normalizeSocialModuleSettings({
      reactionTrayHoverSizePx: 999,
      reactionTrayHoverEasing: 'bounce',
    })
    assert.equal(coercedHover.reactionTrayHoverSizePx, 28)
    assert.equal(coercedHover.reactionTrayHoverEasing, 'ease')
  })

  it('refuses an unknown audience and leaves Social off as a disabled notice (failure path)', () => {
    assert.deepEqual(decideSocialPackSettings({ defaultPostAudience: 'followers' }), {
      ok: false,
      reason: 'invalid_audience',
    })
    assert.deepEqual(decideSocialPackSettings({ defaultPostAudience: 'custom' }), {
      ok: false,
      reason: 'invalid_audience',
    })
    assert.deepEqual(
      decideSocialPackSettings({
        defaultPostAudience: 'followers',
        friendListVisibility: 'only_me',
        storyLifetimeHours: 24,
      }),
      { ok: false, reason: 'invalid_audience' },
    )

    const off = socialPackAdminPage(false)
    assert.equal(off.mode, 'disabled-notice')
    if (off.mode !== 'disabled-notice') return
    assert.equal(off.notice, SOCIAL_PACK_DISABLED_NOTICE)
    assert.match(off.notice, /disabled/i)
    assert.equal('settings' in off, false)
  })

  it('reads Social menu People / Groups / Pages from the composer form (success path)', () => {
    const form = new FormData()
    form.set('defaultPostAudience', 'friends')
    form.set('feedPageSize', '50')
    form.set('commentLengthLimit', '5000')
    form.set('writeRateLimitMax', '60')
    form.set('writeRateLimitWindowSec', '60')
    form.set('showSocialMenu', '1')
    form.set('showSocialMenuPrimary', '1')
    form.set('showSocialMenuSecondary', '1')
    form.set('allowPeople', '1')
    form.set('allowGroups', '1')
    form.set('allowPages', '1')
    form.set('allowSearch', '1')
    form.set('allowDiscover', '1')
    form.set('allowFollowingTab', '1')
    form.set('allowShortVideoLayout', '1')
    const on = socialComposerSettingsFromForm(form)
    assert.equal(on.showSocialMenu, true)
    assert.equal(on.showSocialMenuPrimary, true)
    assert.equal(on.showSocialMenuSecondary, true)
    assert.equal(on.allowPeople, true)
    assert.equal(on.allowGroups, true)
    assert.equal(on.allowPages, true)
    assert.equal(on.allowSearch, true)
    assert.equal(on.allowDiscover, true)
    assert.equal(on.allowFollowingTab, true)
    assert.equal(on.allowShortVideoLayout, true)

    const offForm = new FormData()
    offForm.set('defaultPostAudience', 'friends')
    offForm.set('feedPageSize', '50')
    offForm.set('commentLengthLimit', '5000')
    offForm.set('writeRateLimitMax', '60')
    offForm.set('writeRateLimitWindowSec', '60')
    const off = socialComposerSettingsFromForm(offForm)
    assert.equal(off.showSocialMenu, false)
    assert.equal(off.showSocialMenuPrimary, false)
    assert.equal(off.showSocialMenuSecondary, false)
    assert.equal(off.allowPeople, false)
    assert.equal(off.allowGroups, false)
    assert.equal(off.allowPages, false)
    assert.equal(off.allowSearch, false)
    assert.equal(off.allowDiscover, false)
    assert.equal(off.allowFollowingTab, false)
    assert.equal(off.allowShortVideoLayout, false)
  })

  it('round-trips Site lockdown flags through form + normalize (success path)', () => {
    assert.equal(DEFAULT_SOCIAL_MODULE_SETTINGS.lockdownEnabled, false)
    assert.equal(DEFAULT_SOCIAL_MODULE_SETTINGS.allowRegistrationDuringLockdown, true)

    const form = new FormData()
    form.set('defaultPostAudience', 'friends')
    form.set('lockdownEnabled', '1')
    form.set('allowRegistrationDuringLockdown', '1')
    form.set('guestCanReadPublic', '1')
    form.set('feedPageSize', '50')
    form.set('commentLengthLimit', '5000')
    form.set('writeRateLimitMax', '60')
    form.set('writeRateLimitWindowSec', '60')
    const fromForm = socialComposerSettingsFromForm(form)
    assert.equal(fromForm.lockdownEnabled, true)
    assert.equal(fromForm.allowRegistrationDuringLockdown, true)
    assert.equal(fromForm.guestCanReadPublic, true)

    const saved = decideSocialPackSettings(fromForm)
    assert.equal(saved.ok, true)
    if (!saved.ok) return
    assert.equal(saved.settings.lockdownEnabled, true)
    assert.equal(saved.settings.allowRegistrationDuringLockdown, true)
    assert.equal(saved.settings.guestCanReadPublic, true)

    const offForm = new FormData()
    offForm.set('defaultPostAudience', 'friends')
    offForm.set('feedPageSize', '50')
    offForm.set('commentLengthLimit', '5000')
    offForm.set('writeRateLimitMax', '60')
    offForm.set('writeRateLimitWindowSec', '60')
    const cleared = socialComposerSettingsFromForm(offForm)
    assert.equal(cleared.lockdownEnabled, false)
    assert.equal(cleared.allowRegistrationDuringLockdown, false)
    assert.equal(cleared.guestCanReadPublic, false)

    const loaded = normalizeSocialModuleSettings({
      lockdownEnabled: true,
      allowRegistrationDuringLockdown: false,
      guestCanReadPublic: true,
    })
    assert.equal(loaded.lockdownEnabled, true)
    assert.equal(loaded.allowRegistrationDuringLockdown, false)
    assert.equal(loaded.guestCanReadPublic, true)
  })

  it('effectiveGuestCanReadPublic denies guests under lockdown (failure path)', () => {
    assert.equal(
      effectiveGuestCanReadPublic({
        lockdownEnabled: false,
        guestCanReadPublic: true,
      }),
      true,
    )
    assert.equal(
      effectiveGuestCanReadPublic({
        lockdownEnabled: false,
        guestCanReadPublic: false,
      }),
      false,
    )
    assert.equal(
      effectiveGuestCanReadPublic({
        lockdownEnabled: true,
        guestCanReadPublic: true,
      }),
      false,
    )
    assert.equal(
      socialLockdownBlocksGuest({ lockdownEnabled: true }),
      true,
    )
    assert.equal(
      socialGuestMayShowRegister(
        { lockdownEnabled: true, allowRegistrationDuringLockdown: true },
        true,
      ),
      true,
    )
    assert.equal(
      socialGuestMayShowRegister(
        { lockdownEnabled: true, allowRegistrationDuringLockdown: false },
        true,
      ),
      false,
    )
    assert.equal(
      socialGuestMayShowRegister(
        { lockdownEnabled: false, allowRegistrationDuringLockdown: false },
        true,
      ),
      true,
    )
    assert.equal(
      socialGuestMayShowRegister(
        { lockdownEnabled: false, allowRegistrationDuringLockdown: true },
        false,
      ),
      false,
    )
  })
})
