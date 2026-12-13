/**
 * Module Manager task progress: stage ceilings, chat log, capped tick.
 */
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import {
  CORE_UPDATE_PROGRESS,
  PACK_APPLY_PROGRESS,
  appendFinishedModulesTaskStep,
  modulesTaskProgressStep,
  modulesTaskStageCeiling,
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
    const build = modulesTaskProgressStep('pack', 'build')
    assert.ok(build.percent < migrate.percent)
    assert.equal(PACK_APPLY_PROGRESS.at(-1)?.key, 'start')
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
        stageKey: 'build',
        stageCeiling: 88,
        steps: [{ key: 'migrate', label: 'Migrating database' }],
      }),
    )
    assert.equal(parsed?.percent, 100)
    assert.equal(parsed?.label, 'Building')
    assert.equal(parsed?.stageKey, 'build')
    assert.equal(parsed?.stageCeiling, 88)
    assert.deepEqual(parsed?.steps, [
      { key: 'migrate', label: 'Migrating database' },
    ])
    assert.equal(parseModulesTaskProgress('nope'), null)
  })

  it('stage ceiling stops at the band; last stage caps at 99 until done', () => {
    assert.equal(modulesTaskStageCeiling(12), 12)
    assert.equal(modulesTaskStageCeiling(88), 88)
    assert.equal(modulesTaskStageCeiling(100), 99)
  })

  it('append keeps finished stages in chat order', () => {
    assert.deepEqual(
      appendFinishedModulesTaskStep(
        {
          stageKey: 'download',
          label: 'Downloading core package',
          steps: [],
        },
        'stop',
      ),
      [{ key: 'download', label: 'Downloading core package' }],
    )
  })

  it('a running task advances one percent up to the stage ceiling only', () => {
    assert.equal(advanceModulesTaskPercent(0, 12), 1)
    assert.equal(advanceModulesTaskPercent(11, 12), 12)
    assert.equal(advanceModulesTaskPercent(12, 12), 12)
    assert.equal(advanceModulesTaskPercent(98, 99), 99)
    assert.equal(advanceModulesTaskPercent(99, 99), 99)

    const root = mkdtempSync(path.join(tmpdir(), 'sf-progress-'))
    writeModulesTaskProgress(root, {
      target: 'core',
      action: 'core-update',
      kind: 'core',
      key: 'download',
    })
    let last = bumpModulesTaskProgress(root)
    for (let i = 0; i < 20; i += 1) {
      last = bumpModulesTaskProgress(root)
    }
    assert.equal(last?.label, 'Downloading core package')
    assert.equal(last?.stageCeiling, 12)
    assert.equal(last?.percent, 12)

    const nextStage = writeModulesTaskProgress(root, {
      target: 'core',
      action: 'core-update',
      kind: 'core',
      key: 'stop',
    })
    assert.equal(nextStage.percent, 12)
    assert.equal(nextStage.stageCeiling, 22)
    assert.deepEqual(nextStage.steps, [
      { key: 'download', label: 'Downloading core package' },
    ])
    const after = bumpModulesTaskProgress(root)
    assert.equal(after?.percent, 13)
    assert.notEqual(after?.percent, modulesTaskProgressStep('core', 'stop').percent)
  })
})
