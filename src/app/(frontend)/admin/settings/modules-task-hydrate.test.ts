import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { ModulesTaskProgress } from '@/core/modules/modules-admin/task-progress'

import {
  hydrateModulesTask,
  modulesTaskIsComplete,
  shouldReloadAfterPollMisses,
} from './modules-task-hydrate'

function progress(
  partial: Partial<ModulesTaskProgress> &
    Pick<ModulesTaskProgress, 'target' | 'action' | 'label' | 'percent'>,
): ModulesTaskProgress {
  return {
    at: '2026-12-10T23:43:53.966Z',
    ...partial,
  }
}

describe('hydrateModulesTask', () => {
  it('pass: stored done wins and shows Complete', () => {
    const next = hydrateModulesTask({
      storedDoneTarget: 'core',
      storedTarget: 'core',
      initial: progress({
        target: 'core',
        action: 'core-update',
        label: 'Building',
        percent: 99,
        state: 'accepted',
      }),
    })
    assert.deepEqual(next, { kind: 'complete', target: 'core' })
  })

  it('pass: disk done after restart shows Complete without stored done', () => {
    const next = hydrateModulesTask({
      storedDoneTarget: '',
      storedTarget: 'core',
      initial: progress({
        target: 'core',
        action: 'core-update',
        label: 'Starting service',
        percent: 100,
        state: 'done',
      }),
    })
    assert.deepEqual(next, { kind: 'complete', target: 'core' })
  })

  it('pass: percent 100 without state still completes when following', () => {
    const next = hydrateModulesTask({
      storedDoneTarget: '',
      storedTarget: 'core',
      initial: progress({
        target: 'core',
        action: 'core-update',
        label: 'Done',
        percent: 100,
      }),
    })
    assert.deepEqual(next, { kind: 'complete', target: 'core' })
  })

  it('fail: stale disk done without a stored follow stays idle', () => {
    const next = hydrateModulesTask({
      storedDoneTarget: '',
      storedTarget: '',
      initial: progress({
        target: 'core',
        action: 'core-update',
        label: 'Starting service',
        percent: 100,
        state: 'done',
      }),
    })
    assert.deepEqual(next, { kind: 'idle' })
  })

  it('fail: disk failed surfaces the error console', () => {
    const next = hydrateModulesTask({
      storedDoneTarget: '',
      storedTarget: 'core',
      initial: progress({
        target: 'core',
        action: 'core-update',
        label: 'Core update failed.',
        percent: 88,
        state: 'failed',
        error: 'Core update failed.',
      }),
    })
    assert.equal(next.kind, 'failed')
    if (next.kind !== 'failed') return
    assert.equal(next.error, 'Core update failed.')
  })

  it('pass: stored target with live accepted keeps following', () => {
    const next = hydrateModulesTask({
      storedDoneTarget: '',
      storedTarget: 'core',
      initial: progress({
        target: 'core',
        action: 'core-update',
        label: 'Building',
        percent: 99,
        state: 'accepted',
      }),
    })
    assert.deepEqual(next, {
      kind: 'follow',
      target: 'core',
      label: 'Building',
      percent: 99,
    })
  })
})

describe('shouldReloadAfterPollMisses', () => {
  it('pass: reloads once after live progress goes dark', () => {
    assert.equal(
      shouldReloadAfterPollMisses({
        misses: 4,
        seenLiveProgress: true,
        alreadyReloadedForTarget: false,
      }),
      true,
    )
  })

  it('fail: does not reload before seeing live progress', () => {
    assert.equal(
      shouldReloadAfterPollMisses({
        misses: 10,
        seenLiveProgress: false,
        alreadyReloadedForTarget: false,
      }),
      false,
    )
  })

  it('fail: does not reload twice for the same target', () => {
    assert.equal(
      shouldReloadAfterPollMisses({
        misses: 10,
        seenLiveProgress: true,
        alreadyReloadedForTarget: true,
      }),
      false,
    )
  })
})

describe('modulesTaskIsComplete', () => {
  it('pass: done state or 100 percent', () => {
    assert.equal(modulesTaskIsComplete({ state: 'done', percent: 100 }), true)
    assert.equal(modulesTaskIsComplete({ percent: 100 }), true)
    assert.equal(modulesTaskIsComplete({ state: 'accepted', percent: 99 }), false)
    assert.equal(
      modulesTaskIsComplete({ state: 'done', percent: 100, error: 'nope' }),
      false,
    )
  })
})
