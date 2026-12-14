import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { ModulesTaskProgress } from '@/core/modules/modules-admin/task-progress'

import type { ModulesAdminView } from '@/core/modules/modules-admin/view-model'

import {
  allowModulesTaskSubmit,
  claimModulesTaskSlot,
  decideModulesPoll,
  decideModulesRefresh,
  fetchModulesTaskProgress,
  hydrateModulesTask,
  modulesAdminViewKey,
  modulesProgressBelongsToTask,
  modulesProgressIsFreshForTask,
  modulesResponseNavigates,
  modulesTaskIsComplete,
  patchModulesAdminViewAfterTask,
  refreshModulesDocumentWhenHealthy,
  releaseModulesTaskSlot,
  shouldShowWaitingForHost,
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

describe('shouldShowWaitingForHost', () => {
  it('pass: shows wait after live progress goes dark', () => {
    assert.equal(
      shouldShowWaitingForHost({
        misses: 2,
        seenLiveProgress: true,
      }),
      true,
    )
  })

  it('fail: does not wait before seeing live progress', () => {
    assert.equal(
      shouldShowWaitingForHost({
        misses: 10,
        seenLiveProgress: false,
      }),
      false,
    )
  })

  it('fail: one miss is still within the grace window', () => {
    assert.equal(
      shouldShowWaitingForHost({
        misses: 1,
        seenLiveProgress: true,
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

describe('modulesAdminViewKey', () => {
  function baseView(
    row: Partial<ModulesAdminView['rows'][number]> & { id: string },
  ): ModulesAdminView {
    return {
      core: {
        kind: 'core',
        packageName: '@seraxes/core',
        label: 'Core',
        description: '',
        action: 'update',
        canRemove: false,
        installedVersion: '0.1.33',
        stableVersion: '0.1.34',
      },
      coreBundled: [],
      rows: [
        {
          kind: 'pack',
          id: row.id,
          action: row.action ?? 'install',
          installed: row.installed ?? false,
          installedVersion: row.installedVersion ?? null,
          catalogVersion: '1.0.0',
          remove: row.remove ?? null,
          locked: false,
          unpackaged: false,
          package: '@seraxes/module-x',
          parentPackage: '',
          install: null,
          missingRequires: [],
          missingRequireLabels: [],
          catalogKind: 'product',
          label: row.id,
          description: '',
        },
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
        remove: null,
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
        kind: 'core',
        packageName: '@seraxes/core',
        label: 'Core',
        description: '',
        action: 'update',
        canRemove: false,
        installedVersion: '0.1.37',
        stableVersion: '0.1.37',
      },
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

describe('502 HTML does not navigate', () => {
  const gateway = '<html>502 Bad Gateway</html>'

  it('fail: a 502 HTML response does not navigate', async () => {
    assert.equal(modulesResponseNavigates({ status: 502, body: gateway }), false)
    assert.equal(decideModulesPoll({ status: 502, body: gateway }), 'stay-retry')
    assert.equal(decideModulesRefresh({ status: 502, body: gateway }), 'stay-retry')

    const progress = await fetchModulesTaskProgress(
      async () => new Response(gateway, { status: 502, headers: { 'content-type': 'text/html' } }),
    )
    assert.equal(progress, null)

    let refreshed = false
    const healthDown = await refreshModulesDocumentWhenHealthy({
      fetchImpl: async () => new Response(gateway, { status: 502 }),
      refresh: () => {
        refreshed = true
      },
      documentUrl: '/admin/settings',
    })
    assert.equal(healthDown, 'stay-retry')
    assert.equal(refreshed, false)

    const documentDown = await refreshModulesDocumentWhenHealthy({
      fetchImpl: async (url) => {
        if (String(url).includes('/api/health')) {
          return new Response('{"ok":true,"service":"starforge-core"}', { status: 200 })
        }
        return new Response('<html data-starforge-unavailable="1">Starforge is restarting</html>', {
          status: 502,
        })
      },
      refresh: () => {
        refreshed = true
      },
      documentUrl: '/admin/settings',
    })
    assert.equal(documentDown, 'stay-retry')
    assert.equal(refreshed, false)
  })

  it('pass: router refresh runs only after health ok', async () => {
    let refreshed = false
    const outcome = await refreshModulesDocumentWhenHealthy({
      fetchImpl: async (url) => {
        if (String(url).includes('/api/health')) {
          return new Response('{"ok":true,"service":"starforge-core","database":"up"}', {
            status: 200,
          })
        }
        return new Response('<html><body>Modules</body></html>', { status: 200 })
      },
      refresh: () => {
        refreshed = true
      },
      documentUrl: '/admin/settings',
    })
    assert.equal(outcome, 'refreshed')
    assert.equal(refreshed, true)
    assert.equal(
      decideModulesRefresh({ status: 200, body: '{"ok":false}' }),
      'stay-retry',
    )
  })
})

describe('patchModulesAdminViewAfterTask', () => {
  function view(): ModulesAdminView {
    return {
      core: {
        kind: 'core',
        packageName: '@seraxes/core',
        action: 'update',
        canRemove: false,
        installedVersion: '0.1.0',
        stableVersion: '0.2.0',
        label: 'Core',
        description: '',
      },
      coreBundled: [],
      rows: [
        {
          kind: 'pack',
          id: 'notice-bar',
          action: 'install',
          locked: false,
          catalogVersion: '1.2.0',
          installedVersion: null,
          package: '@seraxes/module-notice-bar',
          parentPackage: '',
          missingRequires: [],
          install: { ids: ['notice-bar'] },
          remove: null,
          catalogKind: 'particle',
          label: 'Notice bar',
          description: '',
          installed: false,
          unpackaged: false,
          missingRequireLabels: [],
        },
      ],
      checkedAt: '2026-12-13T00:00:00.000Z',
      checkError: null,
      checkSource: 'stable',
      hasChecked: true,
    }
  }

  it('pass: install patches the row to installed with Remove', () => {
    const next = patchModulesAdminViewAfterTask(view(), {
      target: 'notice-bar',
      action: 'install',
    })
    const row = next.rows[0]
    assert.equal(row?.installed, true)
    assert.equal(row?.installedVersion, '1.2.0')
    assert.equal(row?.action, 'remove')
    assert.ok(row?.remove)
  })

  it('pass: core update catches the installed version up to stable', () => {
    const next = patchModulesAdminViewAfterTask(view(), {
      target: 'core',
      action: 'core-update',
    })
    assert.equal(next.core.installedVersion, '0.2.0')
    assert.equal(next.core.action, 'none')
  })
})
