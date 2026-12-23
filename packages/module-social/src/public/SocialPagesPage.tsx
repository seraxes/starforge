import type { Metadata } from 'next'
import Link from 'next/link'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import { requireAdminArea } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { withLocalePrefix } from '@/core/i18n/path'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { getSiteChrome } from '@/core/site-chrome'

import { feedOlderHref, readFeedCursor } from '../feed'
import { pageHref } from '../pages'
import { listPagesDirectory } from '../pages-store'
import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { actorMayCreateSocialEntity, socialPublicNavFlags } from '../pack-settings'
import { loadSocialModuleSettings } from '../settings'
import { pageWizardNewHref } from '../wizard/paths'
import { FeedOlderLink } from './FeedOlderLink'
import { FeedTabs } from './FeedTabs'
import { PageAvatar } from './PageAvatar'
import { socialGuestAuthHrefs } from './social-guest-ctas'

type Args = {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ before?: string; beforeId?: string }>
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { locale: localeParam } = await params
  const [settings, chrome] = await Promise.all([getSiteSettings(), getSiteChrome()])
  const siteName = chrome.siteName || settings.siteName

  if (!isValidLocaleCode(localeParam)) {
    return { title: `Not found — ${siteName}` }
  }
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { title: `Not found — ${siteName}` }
  }

  return {
    title: 'Pages',
    description: `Find pages on ${siteName}.`,
  }
}

function pageCoverMediaSrc(coverMediaId: string | null | undefined): string {
  const id = (coverMediaId ?? '').trim()
  return id ? `/api/media/${encodeURIComponent(id)}` : ''
}

/** Pages directory — `/feed/pages`. */
export default async function SocialPagesPage({ params, searchParams }: Args) {
  const [{ locale: localeParam }, query] = await Promise.all([params, searchParams])
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const [settings, session] = await Promise.all([getSiteSettings(), getAppSession()])
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) notFound()

  const userId = session?.user?.id ? String(session.user.id).trim() : ''

  const pack = await loadSocialModuleSettings()
  if (!pack.settings.allowPages) notFound()
  const nextPath = withLocalePrefix('/feed/pages', locale)
  redirectGuestIfSocialLockdown({
    locale,
    nextPath,
    viewerUserId: userId,
    settings: pack.settings,
  })
  const { loginHref, registerHref } = socialGuestAuthHrefs({
    locale,
    nextPath,
    siteSettings: settings,
    packSettings: pack.settings,
  })

  const pageSize = 50
  const directoryCursor = readFeedCursor(query.before, query.beforeId)
  const [directory, staff, t] = await Promise.all([
    listPagesDirectory({
      viewerUserId: userId || null,
      limit: pageSize,
      cursor: directoryCursor,
    }),
    userId ? requireAdminArea('admin.social', 'manage') : Promise.resolve(null),
    getTranslations('product:social'),
  ])
  const canCreate =
    pack.settings.allowPages &&
    actorMayCreateSocialEntity(
      pack.settings.pageWhoCanCreate,
      Boolean(staff?.user?.id),
    )
  const tabFlags = socialPublicNavFlags(pack.settings)
  const lastPage = directory.at(-1)?.page
  const olderHref = feedOlderHref(nextPath, lastPage, pageSize, directory.length)

  return (
    <div className="sf-social-feed-page sf-social-pages-page">
      <FeedTabs locale={locale} active="pages" {...tabFlags} />
      <div className="sf-social-directory-shell">
        <div className="sf-social-directory-toolbar">
          {userId && canCreate ? (
            <div className="sf-social-directory-create">
              <Link
                className="sf-social-directory-create-toggle"
                href={withLocalePrefix(pageWizardNewHref('category'), locale)}
              >
                {t('createPage')}
              </Link>
            </div>
          ) : userId ? null : (
            <p className="sf-social-directory-signin">
              <Link className="sf-social-cta" href={loginHref}>
                {t('signIn')}
              </Link>
              {registerHref ? (
                <>
                  {' · '}
                  <Link className="sf-social-cta" href={registerHref}>
                    {t('register')}
                  </Link>
                </>
              ) : null}
              <span className="layout-muted">{t('guestSignInPagesSuffix')}</span>
            </p>
          )}
        </div>

        <section className="sf-social-directory" aria-label={t('pageDirectoryAriaLabel')}>
          {directory.length === 0 ? (
            <p className="layout-muted">{t('emptyNoPagesYet')}</p>
          ) : (
            <ul className="sf-social-directory-grid">
              {directory.map(({ page, likeCount }) => {
                const coverSrc = pageCoverMediaSrc(page.coverMediaId)
                return (
                  <li key={page.id} className="sf-social-directory-card">
                    <Link
                      href={withLocalePrefix(pageHref(page.slug), locale)}
                      className="sf-social-directory-card-link"
                    >
                      {coverSrc ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={coverSrc}
                          alt=""
                          className="sf-social-directory-card-cover"
                        />
                      ) : (
                        <span
                          className="sf-social-directory-card-cover sf-social-directory-card-cover-empty"
                          aria-hidden
                        />
                      )}
                      <span className="sf-social-directory-card-body">
                        <span className="sf-social-directory-card-identity">
                          <PageAvatar
                            mediaId={page.avatarMediaId}
                            size={40}
                            className="sf-social-directory-card-avatar"
                          />
                          <span className="sf-social-directory-card-title">
                            {page.name}
                          </span>
                        </span>
                        <span className="sf-social-directory-card-meta">
                          {likeCount} like{likeCount === 1 ? '' : 's'}
                        </span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
          {olderHref ? <FeedOlderLink href={olderHref} label={t('feedOlder')} /> : null}
        </section>
      </div>
    </div>
  )
}
