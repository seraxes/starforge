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

import { groupCoverMediaSrc, groupHref } from '../groups'
import {
  ensureDefaultGroupCategories,
  listGroupCategories,
  listGroupsDirectory,
} from '../groups-store'
import { redirectGuestIfSocialLockdown } from '../guest-lockdown'
import { actorMayCreateSocialEntity, socialPublicNavFlags } from '../pack-settings'
import { loadSocialModuleSettings } from '../settings'
import { FeedTabs } from './FeedTabs'
import { socialGuestAuthHrefs } from './social-guest-ctas'
import { CreateGroupForm } from './GroupActions'

type Args = {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ category?: string }>
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { locale: localeParam } = await params
  if (isValidLocaleCode(localeParam)) setRequestLocale(localeParam)
  const [settings, chrome, t] = await Promise.all([
    getSiteSettings(),
    getSiteChrome(),
    getTranslations('product:social'),
  ])
  const siteName = chrome.siteName || settings.siteName

  if (!isValidLocaleCode(localeParam)) {
    return { title: `Not found — ${siteName}` }
  }
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { title: `Not found — ${siteName}` }
  }

  return {
    title: t('navGroups'),
    description: t('metaGroupsDescription', { siteName }),
  }
}

/** Groups directory — `/feed/groups`. */
export default async function SocialGroupsPage({ params, searchParams }: Args) {
  const { locale: localeParam } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const [settings, session, query] = await Promise.all([
    getSiteSettings(),
    getAppSession(),
    searchParams,
  ])
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) notFound()

  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  const categoryId = query.category?.trim() || null

  const pack = await loadSocialModuleSettings()
  if (!pack.settings.allowGroups) notFound()
  const nextPath = withLocalePrefix('/feed/groups', locale)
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

  await ensureDefaultGroupCategories()
  const [categories, directory, staff, t] = await Promise.all([
    listGroupCategories(),
    listGroupsDirectory({ categoryId }),
    userId ? requireAdminArea('admin.social', 'manage') : Promise.resolve(null),
    getTranslations('product:social'),
  ])
  const canCreate =
    pack.settings.allowGroups &&
    actorMayCreateSocialEntity(
      pack.settings.groupWhoCanCreate,
      Boolean(staff?.user?.id),
    )
  const tabFlags = socialPublicNavFlags(pack.settings)
  const groupsHref = withLocalePrefix('/feed/groups', locale)

  return (
    <div className="sf-social-feed-page sf-social-groups-page">
      <FeedTabs locale={locale} active="groups" {...tabFlags} />
      <div className="sf-social-directory-shell">
        <nav className="sf-social-groups-filters" aria-label={t('groupCategoriesAriaLabel')}>
          <Link
            className={
              !categoryId
                ? 'sf-social-groups-filter-link is-active'
                : 'sf-social-groups-filter-link'
            }
            href={groupsHref}
            aria-current={!categoryId ? 'page' : undefined}
          >
            {t('all')}
          </Link>
          {categories.map((cat) => {
            const active = categoryId === cat.id
            return (
              <Link
                key={cat.id}
                className={
                  active
                    ? 'sf-social-groups-filter-link is-active'
                    : 'sf-social-groups-filter-link'
                }
                href={`${groupsHref}?category=${encodeURIComponent(cat.id)}`}
                aria-current={active ? 'page' : undefined}
              >
                {cat.name}
              </Link>
            )
          })}
        </nav>

        <div className="sf-social-directory-toolbar">
          {userId && canCreate ? (
            <CreateGroupForm
              categories={categories}
              defaultVisibility={pack.settings.defaultGroupJoinRule}
            />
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
              <span className="layout-muted">{t('guestSignInGroupsSuffix')}</span>
            </p>
          )}
        </div>

        <section className="sf-social-directory" aria-label={t('groupDirectoryAriaLabel')}>
          {directory.length === 0 ? (
            <p className="layout-muted">{t('emptyNoGroupsYet')}</p>
          ) : (
            <ul className="sf-social-directory-grid">
              {directory.map(({ group, memberCount }) => {
                const coverSrc = groupCoverMediaSrc(group.coverMediaId)
                return (
                  <li key={group.id} className="sf-social-directory-card">
                    <Link
                      href={withLocalePrefix(groupHref(group.slug), locale)}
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
                        <span className="sf-social-directory-card-title">{group.name}</span>
                        <span className="sf-social-directory-card-meta">
                          {memberCount} member{memberCount === 1 ? '' : 's'}
                        </span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
