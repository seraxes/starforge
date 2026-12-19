import React from 'react'
import { headers } from 'next/headers'
import { getLocale } from 'next-intl/server'

import { getAppSession } from '@/core/auth/session'
import { isAppLocale } from '@/core/i18n/locales'
import { withLocalePrefix } from '@/core/i18n/path'
import type { StarforgeModule } from '@/core/modules/types'
import { MODULE_IDS, isCatalogModuleEnabled } from '@/core/settings'

import {
  buildGroupPageShell,
  canManageGroupMembers,
  groupVisibleToViewer,
  isActiveGroupMember,
} from '../groups'
import {
  groupSlugFromPathname,
  pageSlugFromPathname,
} from '../group-page-layout'
import {
  countActiveGroupMembers,
  findGroupBySlug,
  findGroupCategory,
  findGroupMembership,
} from '../groups-store'
import { isPageAdminRow, readPageShellTabs } from '../pages'
import {
  countPageLikes,
  findActivePageHandleValue,
  findPageAdmin,
  findPageLike,
  resolvePublicPageBySegment,
} from '../pages-store'
import { socialLockdownBlocksGuest } from '../pack-settings'
import { SocialEntityTabs } from '../public/SocialEntityTabs'
import { resolveEntityTab } from '../public/entity-tab'
import { SocialGroupHeader } from '../public/SocialGroupHeader'
import { SocialPageHeader } from '../public/SocialPageHeader'
import { loadSocialModuleSettings } from '../settings'
import { viewerMayModerateSocialContent } from '../staff-grant'
import { readSocialEntityHeaderConfig } from './social-entity-header-config'

/**
 * social-entity-header particle — cover, avatar (pages), name, and menus for
 * the current page or group wall. The wall stays on the page. Do not reuse
 * builtin id `social`.
 */
export const socialEntityHeaderModule: StarforgeModule = {
  id: 'social-entity-header',
  name: 'Page and group header',
  description:
    'Cover, avatar, and menus for the current page or group URL. Needs product:social. The wall stays on the page.',
  defaultWidth: 100,
  navViews: [
    { key: 'group', label: 'Group', href: '/feed/g/[slug]' },
    { key: 'page', label: 'Page', href: '/feed/p/[slug]' },
  ],
  render: async ({ slot, settings }) => {
    if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
      return null
    }

    const cfg = readSocialEntityHeaderConfig(slot.config)
    const headerList = await headers()
    const pathname = (headerList.get('x-sf-pathname') || '').trim()
    const pageSlug = pageSlugFromPathname(pathname)
    const groupSlug = pageSlug ? null : groupSlugFromPathname(pathname)
    if (!pageSlug && !groupSlug) return null

    const session = await getAppSession()
    const sessionUserId = session?.user?.id ? String(session.user.id).trim() : ''
    const pack = await loadSocialModuleSettings()
    if (!sessionUserId && socialLockdownBlocksGuest(pack.settings)) {
      return null
    }

    const localeRaw = await getLocale()
    const locale = isAppLocale(localeRaw) ? localeRaw : 'en'
    const eventsEnabled = isCatalogModuleEnabled(settings, MODULE_IDS.events)
    const heading = cfg.heading.trim()

    const body = pageSlug
      ? await renderPageHeader({
          locale,
          slug: pageSlug,
          sessionUserId,
          allowPages: pack.settings.allowPages,
          eventsEnabled,
        })
      : await renderGroupHeader({
          locale,
          slug: groupSlug!,
          sessionUserId,
          allowGroups: pack.settings.allowGroups,
          eventsEnabled,
        })
    if (!body) return null

    return React.createElement(
      'section',
      {
        className: 'sf-social-entity-header-particle',
        'aria-label': pageSlug ? 'Page header' : 'Group header',
      },
      heading
        ? React.createElement('h2', { className: 'sf-social-section-heading' }, heading)
        : null,
      body,
    )
  },
}

async function renderPageHeader({
  locale,
  slug,
  sessionUserId,
  allowPages,
  eventsEnabled,
}: {
  locale: string
  slug: string
  sessionUserId: string
  allowPages: boolean
  eventsEnabled: boolean
}) {
  if (!allowPages) return null

  const staffCanManage = sessionUserId
    ? await viewerMayModerateSocialContent(sessionUserId)
    : false
  const resolved = await resolvePublicPageBySegment(slug, {
    viewerUserId: sessionUserId,
    staffCanOpenDraft: staffCanManage,
  })
  if (resolved.kind !== 'page') return null
  const page = resolved.page

  const [admin, like, likeCount, activeHandle] = await Promise.all([
    sessionUserId ? findPageAdmin(page.id, sessionUserId) : Promise.resolve(null),
    sessionUserId ? findPageLike(page.id, sessionUserId) : Promise.resolve(null),
    countPageLikes(page.id),
    findActivePageHandleValue(page.id),
  ])
  const isAdmin = isPageAdminRow(admin)
  const canManage = isAdmin || staffCanManage
  const canSeeWall = isAdmin || Boolean(like)
  const shellTabs = readPageShellTabs(page.extensions)
  const pagePath = withLocalePrefix(`/feed/p/${page.slug}`, locale)

  return React.createElement(
    React.Fragment,
    null,
    React.createElement(SocialPageHeader, {
      locale,
      page,
      canManageSettings: canManage,
      canEditCover: canManage,
      activeHandle,
      likeCount,
    }),
    React.createElement(SocialEntityTabs, {
      baseHref: pagePath,
      active: resolveEntityTab(
        undefined,
        eventsEnabled,
        canSeeWall ? 'wall' : 'about',
        shellTabs,
      ),
      showCalendar: eventsEnabled,
      tabs: shellTabs,
    }),
  )
}

async function renderGroupHeader({
  locale,
  slug,
  sessionUserId,
  allowGroups,
  eventsEnabled,
}: {
  locale: string
  slug: string
  sessionUserId: string
  allowGroups: boolean
  eventsEnabled: boolean
}) {
  if (!allowGroups) return null

  const group = await findGroupBySlug(slug)
  if (!group) return null

  const staffCanManageHeader = sessionUserId
    ? await viewerMayModerateSocialContent(sessionUserId)
    : false
  if (!groupVisibleToViewer(group, sessionUserId, staffCanManageHeader)) return null

  const [membership, category, memberCount, staffCanManage] = await Promise.all([
    sessionUserId ? findGroupMembership(group.id, sessionUserId) : Promise.resolve(null),
    findGroupCategory(group.categoryId),
    countActiveGroupMembers(group.id),
    sessionUserId ? viewerMayModerateSocialContent(sessionUserId) : Promise.resolve(false),
  ])
  const isMember = isActiveGroupMember(membership)
  const shell = buildGroupPageShell({
    coverMediaId: group.coverMediaId,
    membership,
    extensions: group.extensions,
  })
  const groupPath = withLocalePrefix(`/feed/g/${group.slug}`, locale)

  return React.createElement(
    React.Fragment,
    null,
    React.createElement(SocialGroupHeader, {
      locale,
      group,
      categoryName: category?.name ?? null,
      memberCount,
      canEditCover: canManageGroupMembers(membership) || staffCanManage,
      coverSrc: shell.coverSrc,
      coverFrame: shell.coverFrame,
    }),
    React.createElement(SocialEntityTabs, {
      baseHref: groupPath,
      active: resolveEntityTab(undefined, eventsEnabled, isMember ? 'wall' : 'about'),
      showCalendar: eventsEnabled,
    }),
  )
}
