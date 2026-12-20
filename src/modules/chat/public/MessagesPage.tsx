import type { Metadata } from 'next'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound, redirect } from 'next/navigation'
import React from 'react'

import { getAccessViewer } from '@/core/acl/access'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode, type AppLocale } from '@/core/i18n'
import { withLocalePrefix } from '@/core/i18n/path'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { getSiteChrome } from '@/core/site-chrome'
import { isEmojiInsertEnabled, isRichEditorEnabled } from '@/modules/rich-editor/api.server'

import { callChatDoor, chatInboxDoorReady } from '../pinned-door'
import { loadChatInboxView } from '../load'
import { ChatApp } from './ChatApp'
import { loadChatLabels } from './labels'

type Args = {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return (value[0] ?? '').trim()
  return (value ?? '').trim()
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { locale: localeParam } = await params
  const [settings, chrome] = await Promise.all([getSiteSettings(), getSiteChrome()])
  const siteName = chrome.siteName || settings.siteName
  const t = await getTranslations({
    locale: isValidLocaleCode(localeParam) ? localeParam : 'en',
    namespace: 'product:chat',
  })
  if (!isValidLocaleCode(localeParam)) {
    return { title: siteName }
  }
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.chat)) {
    return { title: siteName }
  }
  return { title: t('title') }
}

export default async function MessagesPage({ params, searchParams }: Args) {
  const { locale: localeParam } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.chat)) notFound()

  if (!(await chatInboxDoorReady())) {
    return (
      <section className="sf-chat-inbox">
        <h1>Messages</h1>
        <p>Your conversations appear here.</p>
      </section>
    )
  }

  const viewer = await getAccessViewer()
  const actorUserId = viewer.userId?.trim() || ''
  if (!actorUserId) {
    redirect(withLocalePrefix('/login?next=/messages', locale as AppLocale))
  }

  const query = await searchParams
  const withUserId = firstParam(query.with)
  let startError: 'refused' | 'rate_limited' | null = null
  if (withUserId) {
    const opened = await callChatDoor<
      | { ok: true; conversation: { id: string }; created: boolean }
      | { ok: false; reason: 'refused' | 'rate_limited' }
    >('openOrCreateDm', { actorUserId, otherUserId: withUserId })
    if (opened?.ok && opened.value.ok) {
      redirect(
        withLocalePrefix(
          `/messages/${opened.value.conversation.id}`,
          locale as AppLocale,
        ),
      )
    }
    startError =
      opened?.ok && !opened.value.ok && opened.value.reason === 'rate_limited'
        ? 'rate_limited'
        : 'refused'
  }

  const [inbox, labels, emojiEnabled] = await Promise.all([
    loadChatInboxView(actorUserId, viewer, locale as AppLocale),
    loadChatLabels(),
    isRichEditorEnabled(settings)
      ? isEmojiInsertEnabled()
      : Promise.resolve(false),
  ])
  const mediaEnabled = isCatalogModuleEnabled(settings, MODULE_IDS.media)

  return (
    <ChatApp
      key={`inbox:${startError ?? 'ok'}`}
      locale={locale}
      actorUserId={actorUserId}
      inboxHref={withLocalePrefix('/messages', locale as AppLocale)}
      emojiEnabled={emojiEnabled}
      mediaEnabled={mediaEnabled}
      labels={labels}
      initialInbox={inbox}
      initialThread={null}
      startError={startError}
    />
  )
}
