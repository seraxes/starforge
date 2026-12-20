import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'

import { loadOptionalPackModule } from '@/core/modules/load-optional-pack-export'

import {
  exportOwnSubscriptionsRecord,
  hideOwnedSubscriptionsContent,
  purgeOwnSubscriptionsRecord,
} from './api.server'

type SubscriptionsServerDoor = {
  exportOwnSubscriptionsRecord: (userId: string) => Promise<unknown>
  hideOwnedSubscriptionsContent: (input: {
    userId: string
    isStaff?: boolean
  }) => Promise<unknown>
  purgeOwnSubscriptionsRecord: (input: { userId: string }) => Promise<unknown>
}

describe('subscriptions host api.server shim', () => {
  it('forwards account doors to the installed pack', async () => {
    const pack = await loadOptionalPackModule<SubscriptionsServerDoor>(
      '@seraxes/module-subscriptions/api.server',
    )
    assert.ok(pack)
    assert.equal(
      await exportOwnSubscriptionsRecord(''),
      await pack!.exportOwnSubscriptionsRecord(''),
    )
    assert.deepEqual(
      await hideOwnedSubscriptionsContent({ userId: '' }),
      await pack!.hideOwnedSubscriptionsContent({ userId: '' }),
    )
    assert.deepEqual(
      await hideOwnedSubscriptionsContent({ userId: 'user-1', isStaff: true }),
      await pack!.hideOwnedSubscriptionsContent({
        userId: 'user-1',
        isStaff: true,
      }),
    )
    assert.deepEqual(
      await purgeOwnSubscriptionsRecord({ userId: '' }),
      await pack!.purgeOwnSubscriptionsRecord({ userId: '' }),
    )
  })

  it('refuses hide and purge when the pinned pack has no server door', async () => {
    const source = await readFile(new URL('./api.server.ts', import.meta.url), 'utf8')
    assert.match(source, /reason: 'disabled'/)
    assert.match(source, /return null/)
    assert.doesNotMatch(
      source,
      /from '@seraxes\/module-subscriptions\/api.server'/,
    )
    assert.equal(
      await loadOptionalPackModule('@seraxes/module-subscriptions/missing-door'),
      null,
    )
  })
})
