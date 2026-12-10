import type { Metadata } from 'next'
import Link from 'next/link'
import { setRequestLocale } from 'next-intl/server'
import { notFound, permanentRedirect } from 'next/navigation'
import React from 'react'

import { getAccessViewer } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { withLocalePrefix } from '@/core/i18n/path'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { getSiteChrome } from '@/core/site-chrome'
import {
  DEFAULT_IMAGE_FRAME,
  FramedImage,
  normalizeImageFrame,
} from '@/modules/media/api'
import { getPersonas } from '@/modules/profiles/api.server'

import { listAlbumItems, listAlbumsForOwner } from '../albums-store'
import { readEntityCoverFrame } from '../groups'
import { pageHandleChangeAllowed } from '../handles'
import {
  isPageAdminRow,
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
import { socialPublicNavFlags } from '../pack-settings'
import { loadSocialModuleSettings } from '../settings'
import { socialGuestAuthHrefs } from './social-guest-ctas'
import { viewerMayModerateSocialContent } from '../staff-grant'
import { AlbumList, CreateAlbumForm } from './AlbumActions'
import { EntityCoverEditor } from './EntityCoverEditor'
import { FeedPostList } from './FeedPostList'
import { FeedTabs } from './FeedTabs'
import { HostedEventsPanel } from './HostedEventsPanel'
import { PageAvatar } from './PageAvatar'
import { PageHandleClaimForm } from './PageHandleClaimForm'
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
  searchParams: Promise<{ tab?: string }>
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

function pageCoverMediaSrc(coverMediaId: string | null | undefined): string {
  const id = (coverMediaId ?? '').trim()
  return id ? `/api/media/${encodeURIComponent(id)}` : ''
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
  const coverSrc = pageCoverMediaSrc(page.coverMediaId)
  const coverFrame = coverSrc ? readEntityCoverFrame(page.extensions) : null
  const avatarFrameRaw = page.extensions?.avatarFrame
  const avatarFrame = normalizeImageFrame(
    avatarFrameRaw && typeof avatarFrameRaw === 'object'
      ? avatarFrameRaw
      : DEFAULT_IMAGE_FRAME,
  )
  const tabFlags = socialPublicNavFlags(pack.settings)

  const posts =
    canSeeWall && activeTab === 'wall' ? await listPageWallPosts(page.id) : []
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
  const settingsHref = `${pagePath}#page-settings`
  const handleHref = `${pagePath}#page-handle`
  const canChangeHandle = pageHandleChangeAllowed(
    page.handleChangedAt,
    pack.settings.pageHandleChangeIntervalDays,
  )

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

  const coverBlock = canEditCover ? (
    <EntityCoverEditor
      kind="page"
      entityId={page.id}
      coverMediaId={page.coverMediaId}
      coverFrame={coverFrame}
      coverSrc={coverSrc || null}
    />
  ) : coverSrc ? (
    <div className="sf-social-entity-cover">
      {coverFrame ? (
        <FramedImage
          src={coverSrc}
          frame={coverFrame}
          shape="wide"
          alt=""
          className="sf-social-entity-cover-frame"
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={coverSrc} alt="" className="sf-social-entity-cover-img" />
      )}
    </div>
  ) : (
    <div
      className="sf-social-entity-cover sf-social-entity-cover-empty"
      aria-hidden="true"
    />
  )

  return (
    <div className="sf-social-feed-page sf-social-entity-page sf-social-page-detail">
      <FeedTabs locale={locale} active="pages" {...tabFlags} />
      <div className="sf-social-feed-column">
        <header className="sf-social-entity-header sf-social-page-header">
          <div className="sf-social-page-header-cover">
            {coverBlock}
            <div className="sf-social-page-header-identity">
              <PageAvatar
                mediaId={page.avatarMediaId}
                frame={avatarFrame}
                size={88}
                className="sf-social-page-header-avatar"
                alt=""
              />
              <div className="sf-social-entity-header-body">
                <p className="sf-social-entity-crumb layout-muted">
                  <Link href={withLocalePrefix('/feed/pages', locale)}>Pages</Link>
                </p>
                <h1 className="sf-social-entity-title">
                  {page.name}
                  {page.verifiedAt ? (
                    <span className="sf-social-entity-verified layout-muted">
                      {' '}
                      · verified
                    </span>
                  ) : null}
                </h1>
                <p className="sf-social-entity-meta layout-muted">
                  {activeHandle ? (
                    <span className="sf-social-entity-visibility">@{activeHandle}</span>
                  ) : page.verifiedAt ? (
                    <span className="sf-social-entity-visibility">verified</span>
                  ) : (
                    <span className="sf-social-entity-visibility">page</span>
                  )}
                  <span aria-hidden="true"> · </span>
                  <span>
                    {likeCount} {likeCount === 1 ? 'like' : 'likes'}
                  </span>
                </p>
              </div>
            </div>
          </div>
        </header>

        {checklistItems.length > 0 ? (
          <PageSetupChecklist
            items={checklistItems}
            settingsHref={settingsHref}
            handleHref={handleHref}
          />
        ) : null}

        <SocialEntityTabs
          baseHref={pagePath}
          active={activeTab}
          showCalendar={eventsEnabled}
          tabs={shellTabs}
        />

        {activeTab === 'about' ? (
          <section className="sf-social-entity-about" aria-label="About">
            {page.description ? (
              <p className="sf-social-entity-description">{page.description}</p>
            ) : (
              <p className="layout-muted">No description yet.</p>
            )}
            {likeBlock}
            {!canSeeWall && userId ? (
              <p className="layout-muted">Like this page to see its wall.</p>
            ) : null}
            {canManageSettings ? (
              <>
                <PageOwnerSettings
                  pageId={page.id}
                  description={page.description}
                  avatarMediaId={page.avatarMediaId}
                  avatarFrame={avatarFrame}
                />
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
              <FeedPostList items={items} locale={locale} />
            )}
          </section>
        ) : null}
      </div>
    </div>
  )
}
