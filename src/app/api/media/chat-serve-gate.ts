/**
 * App-route helper: ask Chat whether this media id is bound and may be served.
 * product:media stays free of Chat imports — routes use loadModuleDoor.
 * A missing Chat door still looks up the Media owner row so a `chat-draft`
 * file does not fall through to the Social unbound allow.
 */

import 'server-only'

import { getAppSession } from '@/core/auth/session'
import { loadModuleDoor } from '@/generated/module-registry.server'

export type ChatServeGate =
  | { kind: 'unbound' }
  | { kind: 'allow' }
  | { kind: 'deny' }

const CHAT_FILE_CONTEXTS = new Set(['chat-draft', 'chat-bound'])

type MediaOwnerRow = {
  context?: string | null
}

async function denyWhenChatDraft(mediaId: string): Promise<ChatServeGate> {
  const mediaDoor = await loadModuleDoor('media-api-server')
  const findOwner = mediaDoor?.findMediaOwnerByMediaId as
    | ((id: string) => Promise<MediaOwnerRow | null>)
    | undefined
  if (!findOwner) return { kind: 'deny' }
  const owner = await findOwner(mediaId)
  if (CHAT_FILE_CONTEXTS.has((owner?.context || '').trim())) {
    return { kind: 'deny' }
  }
  return { kind: 'unbound' }
}

/**
 * Chat bind check for a media id. Bound and refused, a thrown checker, or a
 * missing door on a chat-draft file → deny (404). A file that is neither a
 * chat attachment nor a chat-draft upload continues to the Social gate.
 */
export async function gateChatMediaServe(mediaId: string): Promise<ChatServeGate> {
  const id = mediaId.trim()
  if (!id) return { kind: 'deny' }

  try {
    const session = await getAppSession()
    const viewerUserId = session?.user?.id?.trim() || null
    const door = await loadModuleDoor('chat-api-server')
    const decide = door?.decideChatMediaServeAccess as
      | ((input: {
          mediaId: string
          viewerUserId: string | null
        }) => Promise<
          | { bound: false }
          | { bound: true; allow: false }
          | { bound: true; allow: true }
        >)
      | undefined
    if (!decide) return denyWhenChatDraft(id)
    const decision = await decide({ mediaId: id, viewerUserId })
    if (!decision.bound) return { kind: 'unbound' }
    return decision.allow ? { kind: 'allow' } : { kind: 'deny' }
  } catch (error) {
    console.error('[media] chat serve gate failed', error)
    return { kind: 'deny' }
  }
}
