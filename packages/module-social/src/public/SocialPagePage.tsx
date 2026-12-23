import type { Metadata } from 'next'
import Link from 'next/link'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound, permanentRedirect } from 'next/navigation'
import React from 'react'

import { getAccessViewer } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { withLocalePrefix } from '@/core/i18n/path'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { getSiteChrome } from '@/core/site-chrome'
import { getPersonas } from '@/modules/profiles/api.server'

import { listAlbumItems, listAlbumsForOwner } from '../albums-store'
import { feedOlderHref, readFeedCursor } from '../feed'
import { pageHandleChangeAllowed } from '../handles'
import {
  isPageAdminRow,
  pageSetupChecklistHrefs,
  pageSetupChecklistItems,
  readPageShellTabs,
} from '../pages'
import {
  countPageLikes,
  findActivePageHandleValue,
  findPageAdmin,
  findPageLike,
  findPendingPageHandle,
  listPageWallPosts,
  resolvePublicPageBySegment,
} from '../pages-store'
import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { filterWallPostsForViewer } from '../posts-store'
import { pageWallShowsHeader } from '../group-page-layout'
import { socialPublicNavFlags } from '../pack-settings'
import { loadSocialModuleSettings } from '../settings'
import { socialGuestAuthHrefs } from './social-guest-ctas'
import { viewerMayModerateSocialContent } from '../staff-grant'
import { AlbumList, CreateAlbumForm } from './AlbumActions'
import { EntityReportControl } from './EntityReportControl'
import { FeedOlderLink } from './FeedOlderLink'
import { FeedPostList } from './FeedPostList'
import { FeedTabs } from './FeedTabs'
import { HostedEventsPanel } from './HostedEventsPanel'
import { readPageAvatarFrame, SocialPageHeader } from './SocialPageHeader'
import { PageHandleClaimForm } from './PageHandleClaimForm'
import { DeleteSocialPageButton } from './DeleteSocialPageButton'
import { PageAboutContact } from './PageAboutContact'
import { PageOwnerSettings } from './PageOwnerSettings'
import { PageSetupChecklist } from './PageSetupChecklist'
import {
  AddPageAdminForm,
  LikePageButton,
  PageWallComposer,
  UnlikePageButton,
} from './PageActions'
import { resolveEntityTab, SocialEntityTabs } from './SocialEntityTabs'

type Args = {
  params: Promise<{ locale: string; slug: string }>
  searchParams: Promise<{ tab?: string; before?: string; beforeId?: string }>
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { locale: localeParam, slug } = await params
  const [settings, chrome] = await Promise.all([getSiteSettings(), getSiteChrome()])
  const siteName = chrome.siteName || settings.siteName

  if (!isValidLocaleCode(localeParam)) {
    return { title: `Not found — ${siteName}` }
  }
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { title: `Not found — ${siteName}` }
  }

  const session = await getAppSession()
  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  const staffCanOpenDraft = userId
    ? await viewerMayModerateSocialContent(userId)
    : false
  const resolved = await resolvePublicPageBySegment(slug, {
    viewerUserId: userId,
    staffCanOpenDraft,
  })
  if (resolved.kind !== 'page') return { title: `Not found — ${siteName}` }

  return {
    title: resolved.page.name,
    description: resolved.page.description || `Page on ${siteName}.`,
  }
}

/** Page wall — `/feed/p/[slug]`. Non-likers (and non-admins) do not see wall posts. */
export default async function SocialPagePage({ params, searchParams }: Args) {
  const { locale: localeParam, slug } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const [settings, session, viewer, query] = await Promise.all([
    getSiteSettings(),
    getAppSession(),
    getAccessViewer(),
    searchParams,
  ])
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) notFound()

  const pack = await loadSocialModuleSettings()
  if (!pack.settings.allowPages) notFound()

  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  const staffCanManage = userId
    ? await viewerMayModerateSocialContent(userId)
    : false
  const resolved = await resolvePublicPageBySegment(slug, {
    viewerUserId: userId,
    staffCanOpenDraft: staffCanManage,
  })
  if (resolved.kind === 'not_found') notFound()
  if (resolved.kind === 'redirect') {
    permanentRedirect(withLocalePrefix(resolved.to, locale))
  }
  const page = resolved.page

  const pagePath = withLocalePrefix(`/feed/p/${page.slug}`, locale)
  redirectGuestIfSocialLockdown({
    locale,
    nextPath: pagePath,
    viewerUserId: userId,
    settings: pack.settings,
  })
  const { loginHref, registerHref } = socialGuestAuthHrefs({
    locale,
    nextPath: pagePath,
    siteSettings: settings,
    packSettings: pack.settings,
  })
  const eventsEnabled = isCatalogModuleEnabled(settings, MODULE_IDS.events)

  const [admin, like, likeCount, activeHandle, pendingHandle] = await Promise.all([
    userId ? findPageAdmin(page.id, userId) : Promise.resolve(null),
    userId ? findPageLike(page.id, userId) : Promise.resolve(null),
    countPageLikes(page.id),
    findActivePageHandleValue(page.id),
    findPendingPageHandle(page.id),
  ])
  const isAdmin = isPageAdminRow(admin)
  const isOwner = Boolean(userId) && page.ownerUserId === userId
  const canManageSettings = isAdmin || staffCanManage
  const isLiker = Boolean(like)
  const canSeeWall = isAdmin || isLiker
  const canEditCover = isAdmin || staffCanManage

  const shellTabs = readPageShellTabs(page.extensions)
  const activeTab = resolveEntityTab(
    query.tab,
    eventsEnabled,
    canSeeWall ? 'wall' : 'about',
    shellTabs,
  )
  const avatarFrame = readPageAvatarFrame(page.extensions)
  const showHeader = pageWallShowsHeader(pack.settings)
  const tabFlags = socialPublicNavFlags(pack.settings)
  const t = await getTranslations('product:social')

  const pageSize = pack.settings.feedPageSize
  const wallCursor = readFeedCursor(query.before, query.beforeId)
  const wallPosts =
    canSeeWall && activeTab === 'wall'
      ? await listPageWallPosts(page.id, {
          limit: pageSize,
          cursor: wallCursor,
          viewerUserId: userId || null,
          isPageLiker: isLiker,
          isPageAdmin: isAdmin,
          canManagePosts: staffCanManage,
        })
      : []
  const posts = await filterWallPostsForViewer(userId || null, wallPosts, {
    isPageLiker: isLiker,
    isPageAdmin: isAdmin,
    canManagePosts: staffCanManage,
  })
  const albums =
    canSeeWall && activeTab === 'wall' ? await listAlbumsForOwner('page', page.id) : []
  const personas = await getPersonas(
    posts.map((p) => p.authorUserId),
    viewer,
  )
  const items = posts.map((post) => ({
    post,
    author: personas.get(post.authorUserId) ?? null,
  }))
  const olderHref = feedOlderHref(pagePath, posts.at(-1), pageSize, posts.length, {
    tab: 'wall',
  })
  const itemsByAlbum = new Map(
    await Promise.all(
      albums.map(async (album) => [album.id, await listAlbumItems(album.id)] as const),
    ),
  )

  const hasHandle = Boolean(activeHandle) || Boolean(pendingHandle)
  const checklistItems =
    page.status === 'active' && (isOwner || staffCanManage)
      ? pageSetupChecklistItems({
          avatarMediaId: page.avatarMediaId,
          description: page.description,
          hasHandle,
        })
      : []
  const { settingsHref, handleHref } = pageSetupChecklistHrefs(pagePath)
  const canChangeHandle = pageHandleChangeAllowed(
    page.handleChangedAt,
    pack.settings.pageHandleChangeIntervalDays,
  )

  const header = showHeader ? (
    <SocialPageHeader
      locale={locale}
      page={page}
      canManageSettings={canManageSettings}
      canEditCover={canEditCover}
      activeHandle={activeHandle}
      likeCount={likeCount}
    />
  ) : null

  const likeBlock = !userId ? (
    <p className="sf-social-entity-join-copy">
      <Link className="sf-social-cta" href={loginHref}>
        Sign in
      </Link>
      {registerHref ? (
        <>
          {' · '}
          <Link className="sf-social-cta" href={registerHref}>
            Register
          </Link>
        </>
      ) : null}{' '}
      to like this page or see the wall.
    </p>
  ) : (
    <div className="sf-social-control-row">
      {isLiker ? (
        <UnlikePageButton pageId={page.id} />
      ) : (
        <LikePageButton pageId={page.id} />
      )}
    </div>
  )

  return (
    <div className="sf-social-feed-page sf-social-entity-page sf-social-page-detail">
      <FeedTabs locale={locale} active="pages" {...tabFlags} />
      <div className="sf-social-feed-column">
        {header}

        <EntityReportControl
          kind="page"
          targetId={page.id}
          ownerUserId={page.ownerUserId}
          viewerUserId={userId}
        />

        {checklistItems.length > 0 ? (
          <PageSetupChecklist
            items={checklistItems}
            settingsHref={settingsHref}
            handleHref={handleHref}
          />
        ) : null}

        {showHeader ? (
          <SocialEntityTabs
            baseHref={pagePath}
            active={activeTab}
            showCalendar={eventsEnabled}
            tabs={shellTabs}
          />
        ) : null}

        {activeTab === 'about' ? (
          <section className="sf-social-entity-about" aria-label="About">
            {page.description ? (
              <p className="sf-social-entity-description">{page.description}</p>
            ) : (
              <p className="layout-muted">No description yet.</p>
            )}
            <PageAboutContact
              contact={{
                email: page.email,
                telephone: page.telephone,
                website: page.website,
                whatsapp: page.whatsapp,
                tiktok: page.tiktok,
                instagram: page.instagram,
              }}
            />
            {likeBlock}
            {!canSeeWall && userId ? (
              <p className="layout-muted">Like this page to see its wall.</p>
            ) : null}
            {canManageSettings ? (
              <>
                <PageOwnerSettings
                  pageId={page.id}
                  name={page.name}
                  description={page.description}
                  contact={{
                    email: page.email,
                    telephone: page.telephone,
                    website: page.website,
                    whatsapp: page.whatsapp,
                    tiktok: page.tiktok,
                    instagram: page.instagram,
                  }}
                  avatarMediaId={page.avatarMediaId}
                  avatarFrame={avatarFrame}
                />
                {isOwner || staffCanManage ? (
                  <DeleteSocialPageButton pageId={page.id} locale={locale} />
                ) : null}
                {page.status === 'active' && (isOwner || staffCanManage) ? (
                  <PageHandleClaimForm
                    pageId={page.id}
                    activeHandle={activeHandle}
                    pendingHandle={pendingHandle?.handle ?? null}
                    canChange={canChangeHandle}
                  />
                ) : null}
              </>
            ) : null}
          </section>
        ) : null}

        {activeTab === 'members' ? (
          <div className="sf-social-entity-members-pane">
            {isAdmin ? (
              <section className="sf-social-page-admin" aria-label="Page admins">
                <h2 className="sf-social-section-heading">Admins</h2>
                <AddPageAdminForm pageId={page.id} />
              </section>
            ) : (
              <p className="layout-muted">
                {canSeeWall
                  ? 'Page admin tools are available to page admins.'
                  : 'Like this page to follow its updates. Admin tools stay with page admins.'}
              </p>
            )}
          </div>
        ) : null}

        {activeTab === 'calendar' && eventsEnabled ? (
          <HostedEventsPanel
            locale={locale}
            hostKind="page"
            hostId={page.id}
            canManage={isAdmin}
          />
        ) : null}

        {activeTab === 'wall' ? (
          <section className="sf-social-page-wall" aria-label="Page wall">
            {isAdmin ? <PageWallComposer pageId={page.id} /> : null}
            {canSeeWall ? (
              <section className="sf-social-page-albums" aria-label="Page albums">
                <h2 className="sf-social-section-heading">Albums</h2>
                {isAdmin ? <CreateAlbumForm ownerType="page" ownerId={page.id} /> : null}
                <AlbumList albums={albums} itemsByAlbum={itemsByAlbum} canManage={isAdmin} />
              </section>
            ) : null}
            {!userId ? (
              <p className="layout-muted">Sign in and like this page to see posts.</p>
            ) : !canSeeWall ? (
              <p className="layout-muted">Like this page to see its wall.</p>
            ) : items.length === 0 ? (
              <p className="layout-muted">No posts yet.</p>
            ) : (
              <>
                <FeedPostList items={items} locale={locale} />
                {olderHref ? (
                  <FeedOlderLink href={olderHref} label={t('feedOlderPosts')} />
                ) : null}
              </>
            )}
          </section>
        ) : null}
      </div>
    </div>
  )
}
