import type { Metadata } from 'next'
import Link from 'next/link'
import { setRequestLocale } from 'next-intl/server'
import { notFound, redirect } from 'next/navigation'
import React from 'react'

import { getAccessViewer } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { withLocalePrefix } from '@/core/i18n/path'
import { listMediaCategoryTree } from '@/core/media/category-store'

import { listOrganizerLibraryMedia } from '../member'
import {
  resolveOrganizerLibraryOwner,
  viewerMayManageOrganizerFolders,
  viewerMayOpenOrganizerLibrary,
} from '../organizer-access-server'
import {
  organizerLibraryOwnerFromQuery,
  PUBLIC_ACCOUNT_MEDIA_PATH,
} from '../organizer-library'
import { OrganizerMediaLibrary } from './OrganizerMediaLibrary'

export const metadata: Metadata = {
  title: 'Media',
  robots: { index: false, follow: false },
}

type Args = {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ owner?: string }>
}

export default async function AccountMediaPage({ params, searchParams }: Args) {
  const { locale: localeParam } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const session = await getAppSession()
  if (!session?.user?.id) {
    redirect(`/login?next=${encodeURIComponent(PUBLIC_ACCOUNT_MEDIA_PATH)}`)
  }

  const viewer = await getAccessViewer()
  const query = await searchParams
  const ownerUserId = await resolveOrganizerLibraryOwner({
    viewer,
    requestedOwnerUserId: organizerLibraryOwnerFromQuery(query.owner),
  })
  if (!(await viewerMayOpenOrganizerLibrary(ownerUserId, viewer))) notFound()

  const [docs, tree, canManageFolders] = await Promise.all([
    listOrganizerLibraryMedia(ownerUserId, { limit: 200 }),
    listMediaCategoryTree(ownerUserId),
    viewerMayManageOrganizerFolders(ownerUserId, viewer),
  ])

  const manageHref = withLocalePrefix('/account/events/manage', locale)

  return (
    <article className="cms-page sf-organizer-media-page">
      <header className="cms-page-header">
        <h1>Media</h1>
      </header>
      <p className="lede">
        Your organizer library. Uploads decode to WebP and resize automatically.
      </p>
      <p className="settings-hint">
        <Link href={manageHref}>← Manage events</Link>
      </p>
      <OrganizerMediaLibrary
        ownerUserId={ownerUserId}
        initialDocs={docs}
        initialTree={tree}
        canManageFolders={canManageFolders}
      />
    </article>
  )
}
