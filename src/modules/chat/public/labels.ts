import { getTranslations } from 'next-intl/server'

import type { ChatLabels } from '../view'

export async function loadChatLabels(): Promise<ChatLabels> {
  const t = await getTranslations('product:chat')
  return {
    title: t('title'),
    emptyInbox: t('emptyInbox'),
    newMessage: t('newMessage'),
    searchPeople: t('searchPeople'),
    searchPlaceholder: t('searchPlaceholder'),
    noPeople: t('noPeople'),
    send: t('send'),
    composerPlaceholder: t('composerPlaceholder'),
    seen: t('seen'),
    removed: t('removed'),
    back: t('back'),
    pickConversation: t('pickConversation'),
    genericFailure: t('genericFailure'),
    rateLimited: t('rateLimited'),
    unread: t('unread'),
    signIn: t('signIn'),
  }
}
