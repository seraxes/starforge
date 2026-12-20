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
import { loadChatInboxView, loadChatThreadView } from '../load'
import { ChatApp } from './ChatApp'
import { loadChatLabels } from './labels'

type Args = {
  params: Promise<{ locale: string; conversationId: string }>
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

export default async function MessagesThreadPage({ params }: Args) {
  const { locale: localeParam, conversationId: conversationIdRaw } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.chat)) notFound()
  if (!(await chatInboxDoorReady())) notFound()

  const viewer = await getAccessViewer()
  const actorUserId = viewer.userId?.trim() || ''
  const conversationId = conversationIdRaw.trim()
  if (!actorUserId) {
    redirect(
      withLocalePrefix(`/login?next=/messages/${conversationId}`, locale as AppLocale),
    )
  }

  const thread = await loadChatThreadView(actorUserId, conversationId, viewer)
  if (!thread) notFound()
  await callChatDoor('markRead', {
    actorUserId,
    conversationId,
    lastReadSeq: thread.lastSeq,
  })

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
      key={thread.conversationId}
      locale={locale}
      actorUserId={actorUserId}
      inboxHref={withLocalePrefix('/messages', locale as AppLocale)}
      emojiEnabled={emojiEnabled}
      mediaEnabled={mediaEnabled}
      labels={labels}
      initialInbox={inbox}
      initialThread={thread}
      startError={null}
    />
  )
}
