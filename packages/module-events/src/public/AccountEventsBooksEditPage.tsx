import type { Metadata } from 'next'
import Link from 'next/link'
import { setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import React from 'react'

import { listEventCategories } from '../categories'
import { viewerMayEditMembershipBook } from '../edit-access-server'
import {
  PUBLIC_EVENTS_BOOKS_PATH,
  publicEventsBookEditPath,
} from '../public-manage'
import {
  findMembershipBookById,
  listMembershipLevelsForBook,
  listMembershipRulesForBook,
} from '../membership-books-store'
import { listOrganizerPlaces } from '../store'
import { loadPublicManageContext, publicManageHref } from './manage-load'
import { PublicMembershipBookForm } from './PublicMembershipBookForm'

export const metadata: Metadata = {
  title: 'Edit membership book',
  robots: { index: false, follow: false },
}

type Args = { params: Promise<{ locale: string; bookId: string }> }

export default async function AccountEventsBooksEditPage({ params }: Args) {
  const { locale: localeParam, bookId } = await params
  const id = (bookId || '').trim()
  const ctx = await loadPublicManageContext(
    localeParam,
    publicEventsBookEditPath(id),
  )
  setRequestLocale(ctx.locale)
  if (!id) notFound()

  const book = await findMembershipBookById(id)
  if (!book) notFound()
  if (!(await viewerMayEditMembershipBook(book, ctx.viewer))) notFound()

  const [rules, levels, categories, places] = await Promise.all([
    listMembershipRulesForBook(book.id),
    listMembershipLevelsForBook(book.id),
    listEventCategories(),
    listOrganizerPlaces(book.organizerUserId),
  ])
  const listHref = publicManageHref(ctx.locale, PUBLIC_EVENTS_BOOKS_PATH)

  return (
    <article className="cms-page sf-events-manage-page">
      <header className="cms-page-header">
        <h1>{book.title}</h1>
      </header>
      <p className="lede">
        Add amount or percent rules, category / field / avenue scope, count bands,
        and level badges. Publish when the book should discount tickets.
      </p>
      <p className="settings-hint">
        <Link href={listHref}>← Membership books</Link>
      </p>
      <PublicMembershipBookForm
        key={`${book.id}:${book.title}:${book.published ? '1' : '0'}:${rules.length}:${levels.length}`}
        book={{ id: book.id, title: book.title, published: book.published }}
        rules={rules}
        levels={levels}
        organizerUserId={book.organizerUserId}
        categories={categories
          .filter((category) => category.published)
          .map((category) => ({ id: category.id, label: category.title }))}
        fields={places
          .filter((place) => place.kind === 'field')
          .map((place) => ({ id: place.id, label: place.name }))}
        avenues={places
          .filter((place) => place.kind === 'avenue')
          .map((place) => ({ id: place.id, label: place.name }))}
        listHref={listHref}
      />
    </article>
  )
}
