import type { Metadata } from 'next'
import Link from 'next/link'
import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import {
  PUBLIC_EVENTS_BOOKS_PATH,
  PUBLIC_EVENTS_MANAGE_PATH,
  publicEventsBookEditPath,
} from '../public-manage'
import {
  listAllMembershipBooks,
  listMembershipBooksForOrganizer,
  listPublishedBooksWithProgressForMember,
} from '../membership-books-store'
import type { MembershipEarnedBadge } from '../membership-books'
import { loadPublicManageContext, publicManageHref } from './manage-load'
import { PublicMembershipBookCreateForm } from './PublicMembershipBookCreateForm'

function MembershipBadgeList({ badges }: { badges: MembershipEarnedBadge[] }) {
  if (badges.length === 0) return <>—</>
  return (
    <ul className="sf-events-membership-badges">
      {badges.map((badge) => (
        <li key={badge.levelId} className="sf-events-membership-badge">
          {badge.badgeMediaId ? (
            // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
            <img
              className="sf-events-membership-badge-img"
              src={`/api/media/${encodeURIComponent(badge.badgeMediaId)}`}
              alt=""
              width={32}
              height={32}
            />
          ) : null}
          <span>{badge.badgeTitle}</span>
        </li>
      ))}
    </ul>
  )
}

export const metadata: Metadata = {
  title: 'Membership books',
  robots: { index: false, follow: false },
}

type Args = { params: Promise<{ locale: string }> }

export default async function AccountEventsBooksPage({ params }: Args) {
  const { locale: localeParam } = await params
  const ctx = await loadPublicManageContext(localeParam, PUBLIC_EVENTS_BOOKS_PATH)
  setRequestLocale(ctx.locale)

  const viewerUserId = (ctx.viewer.userId || '').trim()
  if (!viewerUserId) notFound()

  const canCreate = ctx.isStaff || ctx.hasEventsManage
  const ownBooks = ctx.isStaff
    ? await listAllMembershipBooks()
    : canCreate
      ? await listMembershipBooksForOrganizer(viewerUserId)
      : []
  const progressBooks = await listPublishedBooksWithProgressForMember(viewerUserId)
  const ownIds = new Set(ownBooks.map((book) => book.id))
  const memberBooks = progressBooks.filter((entry) => !ownIds.has(entry.book.id))
  const ownProgress = progressBooks.filter((entry) => ownIds.has(entry.book.id))

  const manageHref = publicManageHref(ctx.locale, PUBLIC_EVENTS_MANAGE_PATH)
  const booksHref = publicManageHref(ctx.locale, PUBLIC_EVENTS_BOOKS_PATH)

  return (
    <article className="cms-page sf-events-manage-page">
      <header className="cms-page-header">
        <h1>Membership books</h1>
      </header>
      <p className="lede">
        Organizer loyalty books count checked-in games and visits. Members see books
        they have progress on, including earned badges.
      </p>
      <nav className="sf-events-manage-nav" aria-label="Membership books">
        {ctx.mayOpen ? <Link href={manageHref}>Manage events</Link> : null}
        <Link href={publicManageHref(ctx.locale, '/account/events')}>My events</Link>
        <Link href={booksHref}>Books</Link>
      </nav>

      {canCreate ? (
        <PublicMembershipBookCreateForm locale={ctx.locale} />
      ) : null}

      {canCreate ? (
        ownBooks.length === 0 ? (
          <p className="settings-hint">You have no membership books yet.</p>
        ) : (
          <div className="sf-events-manage-table-wrap">
            <table className="sf-events-manage-table">
              <thead>
                <tr>
                  <th scope="col">Title</th>
                  <th scope="col">Published</th>
                  <th scope="col">Your badges</th>
                  <th scope="col">Edit</th>
                </tr>
              </thead>
              <tbody>
                {ownBooks.map((book) => {
                  const editHref = publicManageHref(
                    ctx.locale,
                    publicEventsBookEditPath(book.id),
                  )
                  const badges =
                    ownProgress.find((entry) => entry.book.id === book.id)?.badges ?? []
                  return (
                    <tr key={book.id}>
                      <td>
                        <Link href={editHref}>{book.title}</Link>
                      </td>
                      <td>{book.published ? 'Yes' : 'No'}</td>
                      <td>
                        <MembershipBadgeList badges={badges} />
                      </td>
                      <td>
                        <Link href={editHref} className="sf-public-btn sf-public-btn-ghost">
                          Edit
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      <section>
        <h2>Your progress</h2>
        {memberBooks.length === 0 ? (
          <p className="settings-hint">You have no membership-book progress yet.</p>
        ) : (
          <div className="sf-events-manage-table-wrap">
            <table className="sf-events-manage-table">
              <thead>
                <tr>
                  <th scope="col">Book</th>
                  <th scope="col">Games</th>
                  <th scope="col">Visits</th>
                  <th scope="col">Badges</th>
                </tr>
              </thead>
              <tbody>
                {memberBooks.map(({ book, progress, badges }) => {
                  const visits = Object.values(progress.visitsByVenueId).reduce(
                    (sum, n) => sum + n,
                    0,
                  )
                  return (
                    <tr key={book.id}>
                      <td>{book.title}</td>
                      <td>{progress.games}</td>
                      <td>{visits}</td>
                      <td>
                        <MembershipBadgeList badges={badges} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </article>
  )
}
