/**
 * Story reply → Chat door. Social does not store a comment as a substitute.
 * Chat off, a missing door, or a thrown door refuses and writes nothing.
 */

import 'server-only'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { canActorInteractWith } from './reactions-store'
import { decideStoryReply, type StoryReplyRefuseReason } from './stories'
import { findStory, viewerCanSeeStory } from './stories-store'

export type StoryReplyResult =
  | { ok: true; conversationId: string; messageId: string }
  | { ok: false; reason: StoryReplyRefuseReason | 'refused' }

async function chatIsEnabled(): Promise<boolean> {
  try {
    const settings = await getSiteSettings()
    return isCatalogModuleEnabled(settings, MODULE_IDS.chat)
  } catch {
    return false
  }
}

type ChatDoor = {
  openOrCreateDm?: (input: {
    actorUserId: string
    otherUserId: string
  }) => Promise<
    | { ok: true; value: { ok: true; conversation: { id: string } } | { ok: false; reason: string } }
    | { ok: false; reason: 'disabled' }
  >
  sendMessage?: (input: {
    actorUserId: string
    conversationId: string
    body: string
    clientKey: string
  }) => Promise<
    | { ok: true; value: { ok: true; message: { id: string } } | { ok: false; reason: string } }
    | { ok: false; reason: 'disabled' }
  >
}

/**
 * Send a story reply through Chat `openOrCreateDm` / `sendMessage`.
 */
export async function replyToStory(input: {
  actorUserId: string
  storyId: string
  body: string
}): Promise<StoryReplyResult> {
  const actorUserId = input.actorUserId.trim()
  const storyId = input.storyId.trim()
  const chatEnabled = await chatIsEnabled()
  const story = storyId ? await findStory(storyId) : null
  const [visible, interactOk] = story
    ? await Promise.all([
        viewerCanSeeStory(actorUserId, storyId),
        canActorInteractWith(actorUserId, story.authorUserId),
      ])
    : [null, false]

  const decision = decideStoryReply({
    actorUserId,
    story,
    body: input.body,
    canView: Boolean(visible),
    canInteract: interactOk,
    chatEnabled,
  })
  if (!decision.ok) return decision

  try {
    const { loadModuleDoor } = await import('@/generated/module-registry.server')
    const door = (await loadModuleDoor('chat-api-server')) as ChatDoor | null
    const openOrCreateDm = door?.openOrCreateDm
    const sendMessage = door?.sendMessage
    if (typeof openOrCreateDm !== 'function' || typeof sendMessage !== 'function') {
      return { ok: false, reason: 'chat_off' }
    }

    const opened = await openOrCreateDm({
      actorUserId,
      otherUserId: decision.otherUserId,
    })
    if (!opened.ok) return { ok: false, reason: 'chat_off' }
    if (!opened.value.ok) return { ok: false, reason: 'refused' }

    const sent = await sendMessage({
      actorUserId,
      conversationId: opened.value.conversation.id,
      body: decision.body,
      clientKey: crypto.randomUUID(),
    })
    if (!sent.ok) return { ok: false, reason: 'chat_off' }
    if (!sent.value.ok) {
      return { ok: false, reason: sent.value.reason === 'empty' ? 'empty' : 'refused' }
    }
    return {
      ok: true,
      conversationId: opened.value.conversation.id,
      messageId: sent.value.message.id,
    }
  } catch (error) {
    console.error('[social] story reply Chat door failed', error)
    return { ok: false, reason: 'chat_off' }
  }
}
