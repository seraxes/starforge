/**
 * Module Manager task progress: one line and a whole-task percent.
 */
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import {
  CORE_UPDATE_PROGRESS,
  PACK_APPLY_PROGRESS,
  modulesTaskProgressStep,
  parseModulesTaskProgress,
} from '../src/core/modules/modules-admin/task-progress.ts'
import {
  advanceModulesTaskPercent,
  bumpModulesTaskProgress,
  writeModulesTaskProgress,
} from './lib/modules-task-progress.mts'

describe('modules task progress', () => {
  it('core update names the download first and finishes at 100', () => {
    const first = modulesTaskProgressStep('core', 'download')
    const last = modulesTaskProgressStep('core', 'start')
    assert.equal(first.label, 'Downloading core package')
    assert.ok(first.percent < last.percent)
    assert.equal(last.percent, 100)
    assert.equal(CORE_UPDATE_PROGRESS.at(-1)?.percent, 100)
  })

  it('pack install syncs before migrate and finishes at 100', () => {
    const sync = modulesTaskProgressStep('pack', 'sync')
    const migrate = modulesTaskProgressStep('pack', 'migrate')
    assert.equal(sync.label, 'Syncing packages')
    assert.ok(sync.percent < migrate.percent)
    assert.equal(PACK_APPLY_PROGRESS.at(-1)?.key, 'restart')
    assert.equal(PACK_APPLY_PROGRESS.at(-1)?.percent, 100)
  })

  it('parses a progress file and clamps the percent', () => {
    const parsed = parseModulesTaskProgress(
      JSON.stringify({
        target: 'core',
        action: 'core-update',
        label: 'Building',
        percent: 140,
        at: '2026-12-08T00:00:00.000Z',
      }),
    )
    assert.equal(parsed?.percent, 100)
    assert.equal(parsed?.label, 'Building')
    assert.equal(parseModulesTaskProgress('nope'), null)
  })

  it('a running task advances one percent and does not jump to the step percent', () => {
    assert.equal(advanceModulesTaskPercent(0), 1)
    assert.equal(advanceModulesTaskPercent(98), 99)
    assert.equal(advanceModulesTaskPercent(99), 99)
    const root = mkdtempSync(path.join(tmpdir(), 'sf-progress-'))
    writeModulesTaskProgress(root, {
      target: 'core',
      action: 'core-update',
      kind: 'core',
      key: 'build',
    })
    const first = bumpModulesTaskProgress(root)
    const second = bumpModulesTaskProgress(root)
    assert.equal(first?.label, 'Building')
    assert.equal(first?.percent, 1)
    assert.equal(second?.percent, 2)
    assert.notEqual(second?.percent, modulesTaskProgressStep('core', 'build').percent)
  })
})
