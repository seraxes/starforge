import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { ModulesTaskProgress } from '@/core/modules/modules-admin/task-progress'

import type { ModulesAdminView } from '@/core/modules/modules-admin/view-model'

import {
  allowModulesTaskSubmit,
  claimModulesTaskSlot,
  hydrateModulesTask,
  modulesAdminViewKey,
  modulesProgressBelongsToTask,
  modulesProgressIsFreshForTask,
  modulesTaskIsComplete,
  releaseModulesTaskSlot,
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

  it('pass: retries reload at 2x threshold when the first hit downtime', () => {
    assert.equal(
      shouldReloadAfterPollMisses({
        misses: 7,
        seenLiveProgress: true,
        alreadyReloadedForTarget: true,
      }),
      false,
    )
    assert.equal(
      shouldReloadAfterPollMisses({
        misses: 8,
        seenLiveProgress: true,
        alreadyReloadedForTarget: true,
      }),
      true,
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

describe('modulesAdminViewKey', () => {
  function baseView(
    row: Partial<ModulesAdminView['rows'][number]> & { id: string },
  ): ModulesAdminView {
    return {
      core: {
        id: 'core',
        label: 'Core',
        description: '',
        action: 'update',
        installedVersion: '0.1.33',
        stableVersion: '0.1.34',
        package: '@seraxes/core',
      } as ModulesAdminView['core'],
      coreBundled: [],
      rows: [
        {
          id: row.id,
          action: row.action ?? 'install',
          installed: row.installed ?? false,
          installedVersion: row.installedVersion ?? null,
          catalogVersion: '1.0.0',
          remove: row.remove ?? false,
          locked: false,
          unpackaged: false,
          package: '@seraxes/module-x',
          parentPackage: '',
          missingRequires: [],
          missingRequireLabels: [],
          catalogKind: 'product',
          label: row.id,
          description: '',
        } as ModulesAdminView['rows'][number],
      ],
      checkedAt: '2026-12-10T00:00:00.000Z',
      checkError: null,
      checkSource: 'stable',
      hasChecked: true,
    }
  }

  it('pass: Install → installed changes the view key', () => {
    const before = modulesAdminViewKey(
      baseView({ id: 'product:maps', action: 'install', installed: false }),
    )
    const after = modulesAdminViewKey(
      baseView({
        id: 'product:maps',
        action: 'none',
        installed: true,
        installedVersion: '0.1.0',
        remove: true,
      }),
    )
    assert.notEqual(before, after)
  })
})

describe('modules task submit lock', () => {
  it('pass: first claim wins; second is refused until release', () => {
    const busy = { current: false }
    assert.equal(claimModulesTaskSlot(busy), true)
    assert.equal(claimModulesTaskSlot(busy), false)
    releaseModulesTaskSlot(busy)
    assert.equal(claimModulesTaskSlot(busy), true)
  })

  it('fail: pending or failed claim blocks form submit', () => {
    assert.equal(
      allowModulesTaskSubmit({ pending: true, claim: () => true }),
      false,
    )
    assert.equal(
      allowModulesTaskSubmit({ pending: false, claim: () => false }),
      false,
    )
    assert.equal(
      allowModulesTaskSubmit({ pending: false, claim: () => true }),
      true,
    )
  })
})

describe('modulesProgressBelongsToTask', () => {
  it('pass: same target matches', () => {
    assert.equal(modulesProgressBelongsToTask('core', 'core'), true)
    assert.equal(modulesProgressBelongsToTask('batch', 'batch'), true)
  })

  it('fail: stale batch progress does not belong to a Core Update', () => {
    assert.equal(modulesProgressBelongsToTask('core', 'batch'), false)
    assert.equal(modulesProgressBelongsToTask('core', ''), false)
    assert.equal(modulesProgressBelongsToTask('', 'core'), false)
  })
})

describe('modulesProgressIsFreshForTask', () => {
  it('pass: progress at or after click is fresh', () => {
    assert.equal(
      modulesProgressIsFreshForTask({
        progressAt: '2026-12-12T15:00:05.000Z',
        taskStartedAt: '2026-12-12T15:00:00.000Z',
      }),
      true,
    )
    assert.equal(
      modulesProgressIsFreshForTask({
        progressAt: '2026-12-12T15:00:00.000Z',
        taskStartedAt: '2026-12-12T15:00:00.000Z',
      }),
      true,
    )
  })

  it('pass: 2s clock skew still counts as fresh', () => {
    assert.equal(
      modulesProgressIsFreshForTask({
        progressAt: '2026-12-12T14:59:59.000Z',
        taskStartedAt: '2026-12-12T15:00:00.000Z',
      }),
      true,
    )
  })

  it('fail: progress from before this click is stale', () => {
    assert.equal(
      modulesProgressIsFreshForTask({
        progressAt: '2026-12-12T14:59:00.000Z',
        taskStartedAt: '2026-12-12T15:00:00.000Z',
      }),
      false,
    )
    assert.equal(
      modulesProgressIsFreshForTask({
        progressAt: 'not-a-date',
        taskStartedAt: '2026-12-12T15:00:00.000Z',
      }),
      false,
    )
  })
})

describe('modulesAdminViewKey stableVersion', () => {
  it('pass: Core stable bump changes the view key', () => {
    const base = {
      core: {
        id: 'core',
        label: 'Core',
        description: '',
        action: 'update',
        installedVersion: '0.1.37',
        stableVersion: '0.1.37',
        package: '@seraxes/core',
      } as ModulesAdminView['core'],
      coreBundled: [],
      rows: [],
      checkedAt: '2026-12-12T00:00:00.000Z',
      checkError: null,
      checkSource: 'stable',
      hasChecked: true,
    } satisfies ModulesAdminView
    const before = modulesAdminViewKey(base)
    const after = modulesAdminViewKey({
      ...base,
      core: { ...base.core, stableVersion: '0.1.39' },
    })
    assert.notEqual(before, after)
  })
})
