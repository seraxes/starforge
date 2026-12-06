import React from 'react'
import { headers } from 'next/headers'

import { getAccessViewer } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import type { StarforgeModule } from '@/core/modules/types'
import { MODULE_IDS, isCatalogModuleEnabled } from '@/core/settings'
import { getPersonaByHandle } from '@/modules/profiles/api.server'

import { memberHandleFromPathname } from '../member-profile'
import { socialLockdownBlocksGuest } from '../pack-settings'
import { SocialMemberAlbumsSection } from '../public/SocialMemberAlbumsSection'
import { loadSocialModuleSettings } from '../settings'
import { readSocialMemberAlbumsConfig } from './social-member-albums-config'

/**
 * social-member-albums particle — albums for the route member.
 * Does not replace `social-albums`. Do not reuse builtin id `social`.
 */
export const socialMemberAlbumsModule: StarforgeModule = {
  id: 'social-member-albums',
  name: 'Social member albums',
  description: 'Member albums from product:social for the current /feed URL.',
  defaultWidth: 33,
  navViews: [
    { key: 'feed', label: 'Social', href: '/feed' },
    { key: 'people', label: 'People', href: '/feed/people' },
  ],
  render: async ({ slot, settings }) => {
    if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
      return null
    }

    const cfg = readSocialMemberAlbumsConfig(slot.config)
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

    return React.createElement(
      'section',
      { className: 'sf-social-member-albums-particle', 'aria-label': 'Social member albums' },
      cfg.heading.trim()
        ? React.createElement('h2', { className: 'sf-social-section-heading' }, cfg.heading.trim())
        : null,
      React.createElement(SocialMemberAlbumsSection, {
        persona: found.persona,
        viewer,
        sessionUserId,
      }),
    )
  },
}
