/**
 * Social notify helper: door record, pack-off soft-fail, self / blocked skip.
 */

import assert from 'node:assert/strict'
import { beforeEach, describe, it, mock } from 'node:test'

type Recorded = {
  userId: string
  kind: string
  sourceModule: string
  sourceId: string
}

let interactOk = true
let doorMode: 'on' | 'off' | 'throw' = 'on'
const recorded: Recorded[] = []

function mockNamed(specifier: string, exports: Record<string, unknown>) {
  mock.module(specifier, {
    namedExports: exports,
  } as unknown as Parameters<typeof mock.module>[1])
}

mockNamed('./reactions-store', {
  canActorInteractWith: async () => interactOk,
})

mockNamed('@/generated/module-registry.server', {
  loadModuleDoor: async () => {
    if (doorMode === 'off') return null
    return {
      recordNotificationThroughDoor: async (input: Recorded) => {
        if (doorMode === 'throw') throw new Error('notifications door failed')
        recorded.push(input)
        return { ok: true, id: 'ntf-1' }
      },
    }
  },
})

const { decideSocialNotify } = await import('./notify-decide')
const { notifySocialMember } = await import('./notify')

describe('social notify', () => {
  beforeEach(() => {
    interactOk = true
    doorMode = 'on'
    recorded.length = 0
  })

  it('records a comment notification for the other member (success path)', async () => {
    assert.equal(
      decideSocialNotify({ actorUserId: 'bob', userId: 'alice', canInteract: true }),
      true,
    )
    await notifySocialMember({
      actorUserId: 'bob',
      userId: 'alice',
      kind: 'comment',
      sourceId: 'c-1',
    })
    await notifySocialMember({
      actorUserId: 'bob',
      userId: 'alice',
      kind: 'reaction',
      sourceId: 'r-1',
    })
    await notifySocialMember({
      actorUserId: 'alice',
      userId: 'carol',
      kind: 'mention',
      sourceId: 'post-1',
    })
    assert.deepEqual(recorded, [
      {
        userId: 'alice',
        kind: 'comment',
        sourceModule: 'product:social',
        sourceId: 'c-1',
      },
      {
        userId: 'alice',
        kind: 'reaction',
        sourceModule: 'product:social',
        sourceId: 'r-1',
      },
      {
        userId: 'carol',
        kind: 'mention',
        sourceModule: 'product:social',
        sourceId: 'post-1',
      },
    ])
  })

  it('skips self and a blocked member, and leaves the write alone when the pack is off', async () => {
    assert.equal(
      decideSocialNotify({ actorUserId: 'alice', userId: 'alice', canInteract: true }),
      false,
    )
    await notifySocialMember({
      actorUserId: 'alice',
      userId: 'alice',
      kind: 'reaction',
      sourceId: 'r-1',
    })
    assert.equal(recorded.length, 0)

    interactOk = false
    assert.equal(
      decideSocialNotify({ actorUserId: 'bob', userId: 'alice', canInteract: false }),
      false,
    )
    await notifySocialMember({
      actorUserId: 'bob',
      userId: 'alice',
      kind: 'mention',
      sourceId: 'post-1',
    })
    assert.equal(recorded.length, 0)

    interactOk = true
    doorMode = 'off'
    await notifySocialMember({
      actorUserId: 'bob',
      userId: 'alice',
      kind: 'comment',
      sourceId: 'c-2',
    })
    assert.equal(recorded.length, 0)

    doorMode = 'throw'
    await notifySocialMember({
      actorUserId: 'bob',
      userId: 'alice',
      kind: 'comment',
      sourceId: 'c-3',
    })
    assert.equal(recorded.length, 0)
  })
})
