/**
 * product:social → Notifications door.
 * Soft-fail so a comment, reaction, or mention write stays saved.
 * Copies the friend-request door pattern in email.ts.
 */

import 'server-only'

import { decideSocialNotify } from './notify-decide'

export type SocialNotifyKind = 'comment' | 'reaction' | 'mention'

export { decideSocialNotify }

/**
 * Record one bell row for another member.
 * Pack off, a missing door, or a thrown door logs and returns.
 */
export async function notifySocialMember(input: {
  actorUserId: string
  userId: string
  kind: SocialNotifyKind
  sourceId: string
}): Promise<void> {
  try {
    const actorUserId = input.actorUserId.trim()
    const userId = input.userId.trim()
    const sourceId = input.sourceId.trim()
    if (!actorUserId || !userId || !sourceId) return
    if (actorUserId === userId || userId.startsWith('host:')) return

    const { canActorInteractWith } = await import('./reactions-store')
    const interactOk = await canActorInteractWith(actorUserId, userId)
    if (!decideSocialNotify({ actorUserId, userId, canInteract: interactOk })) {
      return
    }

    const { loadModuleDoor } = await import('@/generated/module-registry.server')
    const door = await loadModuleDoor('notifications-api-server')
    const record = door?.recordNotificationThroughDoor as
      | ((payload: {
          userId: string
          kind: string
          sourceModule: string
          sourceId: string
        }) => Promise<unknown>)
      | undefined
    if (typeof record !== 'function') return
    await record({
      userId,
      kind: input.kind,
      sourceModule: 'product:social',
      sourceId,
    })
  } catch (error) {
    console.error('[social] notification failed', error)
  }
}
