import React from 'react'
import { headers } from 'next/headers'
import { getLocale } from 'next-intl/server'

import { getAccessViewer } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import { isAppLocale } from '@/core/i18n/locales'
import type { StarforgeModule } from '@/core/modules/types'
import { MODULE_IDS, isCatalogModuleEnabled } from '@/core/settings'
import { getPersonaByHandle } from '@/modules/profiles/api.server'

import { memberHandleFromPathname } from '../member-profile'
import { socialLockdownBlocksGuest } from '../pack-settings'
import { SocialMemberIntroBlock } from '../public/SocialMemberIntroBlock'
import { loadSocialModuleSettings } from '../settings'
import { readSocialIntroConfig } from './social-intro-config'

/**
 * social-intro particle — Details / about / links for the route member.
 * Same path + lockdown gates as social-header. Do not reuse builtin id `social`.
 */
export const socialIntroModule: StarforgeModule = {
  id: 'social-intro',
  name: 'Social intro',
  description: 'Member personal info from product:social for the current /feed URL.',
  defaultWidth: 33,
  navViews: [
    { key: 'feed', label: 'Social', href: '/feed' },
    { key: 'people', label: 'People', href: '/feed/people' },
  ],
  render: async ({ slot, settings }) => {
    if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
      return null
    }

    const cfg = readSocialIntroConfig(slot.config)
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

    const localeRaw = await getLocale()
    const locale = isAppLocale(localeRaw) ? localeRaw : 'en'

    return React.createElement(
      'section',
      { className: 'sf-social-intro-particle', 'aria-label': 'Social intro' },
      cfg.heading.trim()
        ? React.createElement('h2', { className: 'sf-social-section-heading' }, cfg.heading.trim())
        : null,
      React.createElement(SocialMemberIntroBlock, {
        locale,
        persona: found.persona,
        memberSince: found.createdAt,
      }),
    )
  },
}
