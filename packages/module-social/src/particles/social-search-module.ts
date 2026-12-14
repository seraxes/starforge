import React, { Suspense } from 'react'
import { getLocale, getTranslations } from 'next-intl/server'

import { getAppSession } from '@/core/auth/session'
import { isAppLocale } from '@/core/i18n/locales'
import { withLocalePrefix } from '@/core/i18n/path'
import type { StarforgeModule } from '@/core/modules/types'
import { MODULE_IDS, isCatalogModuleEnabled } from '@/core/settings'

import { socialLockdownBlocksGuest } from '../pack-settings'
import { SocialSearchField } from '../public/SocialSearchField'
import { loadSocialModuleSettings } from '../settings'
import { readSocialSearchConfig } from './social-search-config'

/**
 * social-search particle — feed search field, placed in any layout section.
 * Do not reuse the builtin particle id `social` (footer links).
 * Results stay on `/feed`. Pack `allowSearch` hides the field and those results.
 */
export const socialSearchModule: StarforgeModule = {
  id: 'social-search',
  name: 'Social search',
  description: 'Search field for people, groups, and posts. Place it in any layout section.',
  defaultWidth: 33,
  navViews: [{ key: 'feed', label: 'Social', href: '/feed' }],
  render: async ({ slot, settings }) => {
    if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
      return null
    }

    const pack = await loadSocialModuleSettings()
    if (!pack.settings.allowSearch) return null

    const session = await getAppSession()
    const userId = session?.user?.id ? String(session.user.id).trim() : ''
    if (!userId && socialLockdownBlocksGuest(pack.settings)) return null

    const cfg = readSocialSearchConfig(slot.config)
    const localeRaw = await getLocale()
    const locale = isAppLocale(localeRaw) ? localeRaw : 'en'
    const t = await getTranslations('product:social')
    const placeholder = t('feedSearchPlaceholder')
    const action = withLocalePrefix('/feed', locale)
    const heading = cfg.heading.trim()

    return React.createElement(
      'section',
      { className: 'sf-social-search-particle', 'aria-label': heading || placeholder },
      heading
        ? React.createElement('h2', { className: 'sf-social-search-heading' }, heading)
        : null,
      React.createElement(
        Suspense,
        {
          fallback: React.createElement(
            'form',
            {
              method: 'get',
              action,
              className: 'sf-social-search-form',
              role: 'search',
            },
            React.createElement('input', {
              className: 'sf-social-search-input',
              type: 'search',
              name: 'q',
              placeholder,
              'aria-label': placeholder,
              enterKeyHint: 'search',
            }),
          ),
        },
        React.createElement(SocialSearchField, { action, placeholder }),
      ),
    )
  },
}
