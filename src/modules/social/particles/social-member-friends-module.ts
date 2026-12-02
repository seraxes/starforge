import React from 'react'
import { headers } from 'next/headers'
import { getLocale } from 'next-intl/server'

import { getAccessViewer } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import { isAppLocale } from '@/core/i18n/locales'
import type { StarforgeModule } from '@/core/modules/types'
import { MODULE_IDS, isCatalogModuleEnabled } from '@/core/settings'
import { getPersonaByHandle } from '@/modules/profiles/api.server'

import { areBlocked } from '../friends-store'
import { memberHandleFromPathname } from '../member-profile'
import { socialLockdownBlocksGuest } from '../pack-settings'
import { SocialMemberFriendsBlock } from '../public/SocialMemberFriendsBlock'
import { loadSocialModuleSettings } from '../settings'
import { readSocialMemberFriendsConfig } from './social-member-friends-config'

/**
 * social-member-friends particle — accepted friends for the route member.
 * Does not replace `social-friends`. Do not reuse builtin id `social`.
 */
export const socialMemberFriendsModule: StarforgeModule = {
  id: 'social-member-friends',
  name: 'Social member friends',
  description: 'Member friends list from product:social for the current /feed URL.',
  defaultWidth: 33,
  navViews: [
    { key: 'feed', label: 'Social', href: '/feed' },
    { key: 'people', label: 'People', href: '/feed/people' },
  ],
  render: async ({ slot, settings }) => {
    if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
      return null
    }

    const cfg = readSocialMemberFriendsConfig(slot.config)
    const headerList = await headers()
    const pathname = (headerList.get('x-sf-pathname') || '').trim()
    const handle = memberHandleFromPathname(pathname)
    if (!handle) return null

    const session = await getAppSession()
    const sessionUserId = session?.user?.id ? String(session.user.id).trim() : ''
    const pack = await loadSocialModuleSettings()

    if (!sessionUserId && socialLockdownBlocksGuest(pack.settings)) {
      return null
    }

    const viewer = await getAccessViewer()
    const found = await getPersonaByHandle(handle, viewer)
    if (!found) return null

    const ownerUserId = found.persona.userId.trim()
    if (
      sessionUserId &&
      sessionUserId !== ownerUserId &&
      (await areBlocked(sessionUserId, ownerUserId))
    ) {
      return null
    }

    const localeRaw = await getLocale()
    const locale = isAppLocale(localeRaw) ? localeRaw : 'en'

    return React.createElement(
      'section',
      { className: 'sf-social-member-friends-particle', 'aria-label': 'Social member friends' },
      cfg.heading.trim()
        ? React.createElement('h2', { className: 'sf-social-section-heading' }, cfg.heading.trim())
        : null,
      React.createElement(SocialMemberFriendsBlock, {
        locale,
        ownerUserId,
        sessionUserId,
        viewer,
        visibility: pack.settings.friendListVisibility,
        emptyMessage: cfg.emptyMessage,
        limit: cfg.limit,
      }),
    )
  },
}
