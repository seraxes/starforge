/**
 * Settings → Modules apply unit tests (M5).
 * Injected runners / socket — no live systemd, GitHub, or allowlist writes.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import type { ModuleCatalogRow } from './lib/module-catalog.mts'
import type { ModulesCheckResult } from './lib/modules-check.mts'
import {
  coreUpdateSkipsModulesSync,
  executeModulesApplyIfSocketPresent,
  planModulesApply,
  planModulesApplyBatch,
  planModulesApplySteps,
  parseModulesApplyArgv,
  planModulesCoreUpdateSteps,
  planUpdatePreservation,
  runModulesApplyIfSocketPresent,
  runModulesApplyPlan,
  type ModulesApplyAllowlistFile,
} from './lib/modules-apply.mts'
import {
  downloadComesBeforeStop,
  failedDirForTarget,
  loadEnvForNpmFromFiles,
  MEDIA_DIR_NAME,
  previousDirForTarget,
  releaseDirForTarget,
} from './lib/install-update.mts'
import { PACK_APPLY_MIGRATE_WINDOW } from './lib/pack-apply-migrate-order.mts'
import { INSTALL_IDENTITY_TIMEOUT } from './lib/install-health.mts'
import { modulesTaskProgressPath } from './lib/modules-task-progress.mts'
import { runStagedPackApply } from './lib/pack-apply-release.mts'
import {
  acquireUpdateLockExclusiveCreate,
  updateLockPath,
  withInstallUpdateLock,
} from './lib/install-update-lock.mts'
import {
  formatEnvFile,
  MIN_SIGNING_SECRET_LENGTH,
  type InstallSecrets,
  type StarforgeEnvValues,
} from './lib/install-core.mts'

function row(
  partial: Partial<ModuleCatalogRow> & Pick<ModuleCatalogRow, 'id'>,
): ModuleCatalogRow {
  return {
    kind: 'product',
    label: partial.id,
    package: '',
    parentPackage: '',
    version: '1.0.0',
    requires: [],
    locked: false,
    ...partial,
  }
}

const CATALOG: ModuleCatalogRow[] = [
  row({
    id: 'product:media',
    label: 'Media',
    package: '@seraxes/module-media',
    version: '1.0.0',
    locked: true,
  }),
  row({
    id: 'product:forms',
    label: 'Forms',
    package: '@seraxes/module-forms',
    version: '1.0.0',
    locked: true,
  }),
  row({
    id: 'product:events',
    label: 'Events',
    package: '@seraxes/module-events',
    version: '2.0.0',
    requires: ['product:forms'],
  }),
  row({
    id: 'event-list',
    kind: 'particle',
    label: 'Event list',
    parentPackage: '@seraxes/module-events',
    version: '2.0.0',
    requires: ['product:events'],
  }),
  row({
    id: 'notice-bar',
    kind: 'particle',
    label: 'Notice bar',
    package: '@seraxes/module-notice-bar',
    version: '1.2.0',
  }),
]

function check(
  overrides: Partial<ModulesCheckResult> = {},
): ModulesCheckResult {
  return {
    catalog: CATALOG,
    coreVersion: '0.2.0',
    checkedAt: '2026-12-07T12:00:00.000Z',
    error: null,
    source: 'stable',
    ...overrides,
  }
}

function allowlistFile(
  ids: string[],
  registry: ModulesApplyAllowlistFile['registryPackages'] = {},
): ModulesApplyAllowlistFile {
  return {
    flavor: 'custom',
    hero: 'default',
    presets: { custom: ids },
    modules: ids,
    registryPackages: registry,
  }
}

function validSecrets(): InstallSecrets {
  return {
    payloadSecret: 'a'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-payload',
    betterAuthSecret: 'b'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-better',
    payCredentialsKey: 'c'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-paycred',
    serverActionsEncryptionKey: 'd'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-actions',
  }
}

function validEnvValues(
  overrides: Partial<StarforgeEnvValues> = {},
): StarforgeEnvValues {
  const secrets = validSecrets()
  return {
    DATABASE_URL: 'postgresql://starforge:starforge@127.0.0.1:5432/starforge',
    REDIS_URL: 'redis://127.0.0.1:6379',
    PAYLOAD_SECRET: secrets.payloadSecret,
    BETTER_AUTH_SECRET: secrets.betterAuthSecret,
    SF_PAY_CREDENTIALS_KEY: secrets.payCredentialsKey,
    NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: secrets.serverActionsEncryptionKey,
    BETTER_AUTH_URL: 'https://example.com',
    NEXT_PUBLIC_APP_URL: 'https://example.com',
    STARFORGE_TRUSTED_PROXY_HOPS: '1',
    STARFORGE_ADMIN_EMAILS: 'owner@example.com',
    STARFORGE_DEVELOPER_ADMIN_EMAILS: 'owner@example.com',
    ...overrides,
  }
}

describe('modules-apply batch pass', () => {
  it('pass: two updates share one release sync and one build', () => {
    const ids = ['product:media', 'product:forms', 'product:events', 'notice-bar']
    const plan = planModulesApplyBatch({
      ids: ['product:events', 'notice-bar'],
      check: check(),
      installedCoreVersion: '0.1.0',
      allowlistIds: ids,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-events': '1.0.0',
        '@seraxes/module-notice-bar': '1.0.0',
      },
      allowlistFile: allowlistFile(ids, {
        'product:events': {
          name: '@seraxes/module-events',
          version: '1.0.0',
          localPath: 'packages/module-events',
        },
        'notice-bar': {
          name: '@seraxes/module-notice-bar',
          version: '1.0.0',
          localPath: 'packages/module-notice-bar',
        },
      }),
    })
    assert.equal(plan.ok, true)
    if (!plan.ok) return
    assert.equal(plan.id, 'batch')
    assert.equal(plan.steps.length, 8)
    assert.equal(plan.steps[0]?.phase, 'copy-release')
    assert.equal(plan.steps.find((step) => step.phase === 'build')?.cwd, 'release')
    assert.equal(plan.steps.at(-1)?.phase, 'start-service')
    const phases = plan.steps.map((step) => step.phase)
    assert.ok(phases.indexOf('build') < phases.indexOf('stop-service'))
    assert.ok(phases.indexOf('stop-service') < phases.indexOf('db-migrate'))
    assert.equal(plan.nextAllowlist.registryPackages?.['product:events']?.version, '2.0.0')
    assert.equal(plan.nextAllowlist.registryPackages?.['notice-bar']?.version, '1.2.0')
  })

  it('fail: install without its dependency is refused', () => {
    const catalog: ModuleCatalogRow[] = [
      ...CATALOG,
      row({
        id: 'product:profiles',
        label: 'Profiles',
        package: '@seraxes/module-profiles',
        requires: ['product:forms'],
      }),
      row({
        id: 'product:social',
        label: 'Social',
        package: '@seraxes/module-social',
        requires: ['product:profiles'],
      }),
    ]
    const ids = ['product:media', 'product:forms']
    const plan = planModulesApplyBatch({
      ids: ['product:social'],
      check: check({ catalog }),
      installedCoreVersion: '0.1.0',
      allowlistIds: ids,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
      },
      allowlistFile: allowlistFile(ids),
    })
    assert.equal(plan.ok, false)
    if (plan.ok) return
    assert.match(plan.detail, /needs Profiles installed first/)
  })

  it('pass: install and its dependency in one pass are both added', () => {
    const catalog: ModuleCatalogRow[] = [
      ...CATALOG,
      row({
        id: 'product:profiles',
        label: 'Profiles',
        package: '@seraxes/module-profiles',
        requires: ['product:forms'],
      }),
      row({
        id: 'product:social',
        label: 'Social',
        package: '@seraxes/module-social',
        requires: ['product:profiles'],
      }),
    ]
    const ids = ['product:media', 'product:forms']
    const plan = planModulesApplyBatch({
      ids: ['product:social', 'product:profiles'],
      check: check({ catalog }),
      installedCoreVersion: '0.1.0',
      allowlistIds: ids,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
      },
      allowlistFile: allowlistFile(ids),
    })
    assert.equal(plan.ok, true)
    if (!plan.ok) return
    const next = plan.nextAllowlist.modules ?? []
    const profilesAt = next.indexOf('product:profiles')
    const socialAt = next.indexOf('product:social')
    assert.ok(profilesAt >= 0 && socialAt >= 0)
    assert.equal(plan.steps.filter((step) => step.phase === 'build').length, 1)
  })

  it('pass: batch argv accepts many ids; a single apply still refuses a second id', () => {
    const batch = parseModulesApplyArgv(['batch', 'product:events', 'notice-bar'])
    assert.equal(batch.ok, true)
    if (!batch.ok) return
    assert.deepEqual(batch.ids, ['product:events', 'notice-bar'])
    const single = parseModulesApplyArgv(['update', 'product:events', 'notice-bar'])
    assert.equal(single.ok, false)
  })
})

describe('modules-apply install adds requires', () => {
  it('fail: install is refused when a hard require is not installed', () => {
    const ids = ['product:media']
    const plan = planModulesApply({
      action: 'install',
      id: 'product:events',
      check: check(),
      installedCoreVersion: '0.1.0',
      allowlistIds: ids,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
      },
      allowlistFile: allowlistFile(ids),
    })
    assert.equal(plan.ok, false)
    if (plan.ok) return
    assert.match(plan.detail, /needs Forms installed first/)
  })

  it('pass: install of events keeps Forms and adds only Events', () => {
    const ids = ['product:media', 'product:forms']
    const plan = planModulesApply({
      action: 'install',
      id: 'product:events',
      check: check(),
      installedCoreVersion: '0.1.0',
      allowlistIds: ids,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
      },
      allowlistFile: allowlistFile(ids, {
        'product:forms': {
          name: '@seraxes/module-forms',
          version: '1.0.0',
          localPath: 'packages/module-forms',
        },
      }),
    })
    assert.equal(plan.ok, true)
    if (!plan.ok) return
    assert.equal(plan.writesAllowlist, true)
    const nextIds = plan.nextAllowlist.modules ?? []
    assert.ok(nextIds.includes('product:events'))
    assert.ok(
      nextIds.includes('product:forms'),
      'install must keep / add requires',
    )
    assert.equal(
      plan.nextAllowlist.registryPackages?.['product:events']?.name,
      '@seraxes/module-events',
    )
    assert.equal(
      plan.nextAllowlist.registryPackages?.['product:events']?.version,
      '2.0.0',
    )
  })
})

describe('modules-apply remove of a still-required id does not write', () => {
  it('fail: remove of product:events while event-list requires it does not write', () => {
    const ids = [
      'product:media',
      'product:forms',
      'product:events',
      'event-list',
    ]
    const plan = planModulesApply({
      action: 'remove',
      id: 'product:events',
      check: check(),
      installedCoreVersion: '0.1.0',
      allowlistIds: ids,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-events': '2.0.0',
      },
      allowlistFile: allowlistFile(ids, {
        'product:events': {
          name: '@seraxes/module-events',
          version: '2.0.0',
          localPath: 'packages/module-events',
        },
      }),
    })
    assert.equal(plan.ok, false)
    assert.equal(plan.writesAllowlist, false)
    assert.match(plan.detail, /Remove is not available|still required/i)
  })
})

function applyRunners(opts: {
  allowlistPath: string
  onWrite?: () => void
  onStep?: () => void | Promise<void>
}): {
  snapshotAllowlist: () => Buffer
  writeAllowlist: (file: ModulesApplyAllowlistFile) => void
  restoreAllowlist: (snapshot: string | Buffer) => void
  runStep: () => void | Promise<void>
} {
  return {
    snapshotAllowlist: () => readFileSync(opts.allowlistPath),
    writeAllowlist: (file) => {
      opts.onWrite?.()
      writeFileSync(
        opts.allowlistPath,
        `${JSON.stringify(file, null, 2)}\n`,
        'utf8',
      )
    },
    restoreAllowlist: (snapshot) => {
      writeFileSync(opts.allowlistPath, snapshot)
    },
    runStep: async () => {
      await opts.onStep?.()
    },
  }
}

describe('modules-apply missing socket does not write', () => {
  it('fail: a missing host socket refuses before writeAllowlist', async () => {
    const ids = ['product:media', 'product:forms']
    const previous = allowlistFile(ids)
    const plan = planModulesApply({
      action: 'install',
      id: 'notice-bar',
      check: check(),
      installedCoreVersion: '0.1.0',
      allowlistIds: ids,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
      },
      allowlistFile: previous,
    })
    assert.equal(plan.ok, true)
    if (!plan.ok) return

    let wrote = false
    const gated = await runModulesApplyIfSocketPresent({
      plan,
      previousAllowlist: previous,
      viewPackageVersion: async (_name, version) => version,
      socketPath: '/tmp/starforge-missing-host.sock',
      socketExists: () => false,
      runners: {
        snapshotAllowlist: () => Buffer.from('{}'),
        writeAllowlist: () => {
          wrote = true
        },
        restoreAllowlist: () => {},
        runStep: async () => {},
      },
    })
    assert.equal(gated.ok, false)
    assert.equal(gated.wroteAllowlist, false)
    assert.equal(wrote, false)
    assert.match(gated.detail, /socket missing/i)

    const gateOnly = await executeModulesApplyIfSocketPresent({
      socketPath: '/tmp/starforge-missing-host.sock',
      socketExists: () => false,
      writeAllowlist: () => {
        wrote = true
        return 'nope'
      },
    })
    assert.equal(gateOnly.ok, false)
    assert.equal(gateOnly.wroteAllowlist, false)
    assert.equal(wrote, false)
  })
})

describe('modules-apply loads env like update', () => {
  it('pass: npm step env comes from env file + token, not empty process.env', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-env-'))
    try {
      const envFilePath = path.join(root, 'starforge.env')
      const tokenPath = path.join(root, 'npm-token')
      writeFileSync(
        envFilePath,
        [
          'DATABASE_URL=postgresql://starforge:starforge@127.0.0.1:5432/starforge',
          'NEXT_PUBLIC_APP_URL=https://example.com',
        ].join('\n'),
        'utf8',
      )
      writeFileSync(tokenPath, 'ghp_test_token_for_apply\n', 'utf8')

      const baseEnv: NodeJS.ProcessEnv = {
        NODE_ENV: 'test',
        PATH: process.env.PATH,
        STARFORGE_SEEDING: '1',
      }
      assert.equal(baseEnv.DATABASE_URL, undefined)
      assert.equal(baseEnv.NODE_AUTH_TOKEN, undefined)
      assert.equal(baseEnv.NEXT_PUBLIC_APP_URL, undefined)
      assert.equal(baseEnv.STARFORGE_MODULE_SOURCE, undefined)

      const loaded = loadEnvForNpmFromFiles({
        envFilePath,
        npmAuthFilePath: tokenPath,
        baseEnv,
      })
      assert.equal(loaded.ok, true)
      if (!loaded.ok) return

      // Simulate the npm step receiving the loaded env object.
      const npmEnv = loaded.env

      assert.equal(
        npmEnv.DATABASE_URL,
        'postgresql://starforge:starforge@127.0.0.1:5432/starforge',
      )
      assert.equal(npmEnv.NEXT_PUBLIC_APP_URL, 'https://example.com')
      assert.equal(npmEnv.NODE_AUTH_TOKEN, 'ghp_test_token_for_apply')
      assert.equal(npmEnv.STARFORGE_MODULE_SOURCE, 'registry')
      assert.equal(npmEnv.STARFORGE_SEEDING, undefined)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('modules-apply release tree', () => {
  it('fail: a thrown build deletes .release, does not stop, and leaves the live allowlist', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-build-fail-'))
    const target = path.join(root, 'install')
    try {
      const liveBody = '{"modules":["live"]}\n'
      mkdirSync(path.join(target, 'src'), { recursive: true })
      mkdirSync(path.join(target, 'media'), { recursive: true })
      writeFileSync(path.join(target, 'starforge.modules.json'), liveBody)
      writeFileSync(path.join(target, 'src', 'app.ts'), 'export const live = "old"\n')
      writeFileSync(path.join(target, 'media', 'photo.jpg'), 'keep-upload')
      const calls: string[] = []
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: { modules: ['notice-bar'] },
        runners: {
          modulesSync: (cwd) => {
            calls.push(`sync:${cwd}`)
          },
          build: () => {
            calls.push('build')
            throw new Error('build failed')
          },
          migrate: () => {
            calls.push('migrate')
          },
          stopService: () => {
            calls.push('stop')
          },
          startService: () => {
            calls.push('start')
          },
        },
      })
      assert.equal(ran.ok, false)
      assert.match(ran.detail, /build failed/)
      assert.ok(calls.includes('build'))
      assert.equal(calls.includes('stop'), false)
      assert.equal(calls.includes('start'), false)
      assert.equal(calls.includes('migrate'), false)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(calls[0], `sync:${releaseDirForTarget(target)}`)
      assert.equal(existsSync(releaseDirForTarget(target)), false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: a thrown copy deletes .release, does not stop, and leaves the live allowlist', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-copy-fail-'))
    const target = path.join(root, 'install')
    try {
      const liveBody = '{"modules":["live"]}\n'
      mkdirSync(target, { recursive: true })
      writeFileSync(path.join(target, 'starforge.modules.json'), liveBody)
      const releaseDir = releaseDirForTarget(target)
      const calls: string[] = []
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: { modules: ['notice-bar'] },
        runners: {
          copyRelease: () => {
            mkdirSync(releaseDir, { recursive: true })
            writeFileSync(path.join(releaseDir, 'partial.txt'), 'x')
            throw new Error('copy failed')
          },
          modulesSync: () => {
            calls.push('sync')
          },
          build: () => {
            calls.push('build')
          },
          migrate: () => {
            calls.push('migrate')
          },
          stopService: () => {
            calls.push('stop')
          },
          startService: () => {
            calls.push('start')
          },
        },
      })
      assert.equal(ran.ok, false)
      assert.match(ran.detail, /copy failed/)
      assert.deepEqual(calls, [])
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
      assert.equal(existsSync(releaseDir), false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: npm view refuses before the release exists', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-view-fail-'))
    const target = path.join(root, 'install')
    try {
      const liveBody = '{"modules":["live"]}\n'
      mkdirSync(target, { recursive: true })
      writeFileSync(path.join(target, 'starforge.modules.json'), liveBody)
      let copied = false
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: { modules: ['notice-bar'] },
        beforeRelease: async () => ({ ok: false, detail: 'npm view failed' }),
        runners: {
          copyRelease: () => {
            copied = true
          },
          modulesSync: () => {},
          build: () => {},
          migrate: () => {},
          stopService: () => {},
          startService: () => {},
        },
      })
      assert.equal(ran.ok, false)
      assert.match(ran.detail, /npm view failed/)
      assert.equal(copied, false)
      assert.equal(existsSync(releaseDirForTarget(target)), false)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('pass: build runs in .release before stop; exchange moves the allowlist and keeps media', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-release-ok-'))
    const target = path.join(root, 'install')
    try {
      const liveBody = '{"modules":["live"]}\n'
      const next = { modules: ['notice-bar'] }
      const nextBody = `${JSON.stringify(next, null, 2)}\n`
      mkdirSync(path.join(target, 'src'), { recursive: true })
      mkdirSync(path.join(target, 'media'), { recursive: true })
      mkdirSync(path.join(target, '.starforge'), { recursive: true })
      writeFileSync(path.join(target, 'starforge.modules.json'), liveBody)
      writeFileSync(path.join(target, 'src', 'app.ts'), 'export const live = "old"\n')
      writeFileSync(path.join(target, 'media', 'photo.jpg'), 'keep-upload')
      writeFileSync(path.join(target, '.starforge', 'note'), 'keep-state')
      const calls: string[] = []
      const releaseDir = releaseDirForTarget(target)
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: next,
        runners: {
          modulesSync: (cwd) => {
            calls.push(`sync:${cwd}`)
          },
          build: (cwd) => {
            calls.push(`build:${cwd}`)
            assert.equal(existsSync(path.join(cwd, 'media')), false)
            assert.equal(existsSync(path.join(cwd, '.starforge')), false)
            assert.equal(readFileSync(path.join(cwd, 'starforge.modules.json'), 'utf8'), nextBody)
            assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
            writeFileSync(path.join(cwd, 'src', 'marker.txt'), 'release')
          },
          migrate: (cwd) => {
            calls.push(`migrate:${cwd}`)
          },
          stopService: () => {
            calls.push('stop')
          },
          startService: () => {
            calls.push('start')
          },
        },
      })
      assert.equal(ran.ok, true)
      const buildIdx = calls.findIndex((call) => call.startsWith('build:'))
      const stopIdx = calls.indexOf('stop')
      const migrateIdx = calls.findIndex((call) => call.startsWith('migrate:'))
      assert.ok(buildIdx >= 0)
      assert.ok(stopIdx > buildIdx)
      assert.ok(migrateIdx > stopIdx)
      assert.equal(calls[buildIdx], `build:${releaseDir}`)
      assert.equal(calls[migrateIdx], `migrate:${releaseDir}`)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), nextBody)
      assert.equal(readFileSync(path.join(target, 'src', 'marker.txt'), 'utf8'), 'release')
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(readFileSync(path.join(target, '.starforge', 'note'), 'utf8'), 'keep-state')
      assert.match(
        readFileSync(path.join(previousDirForTarget(target), 'src', 'app.ts'), 'utf8'),
        /old/,
      )
      assert.equal(
        existsSync(path.join(previousDirForTarget(target), 'src', 'marker.txt')),
        false,
      )
      assert.equal(existsSync(releaseDir), false)
      assert.equal(existsSync(failedDirForTarget(target)), false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: migrate after stop starts the old service and leaves the live allowlist', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-migrate-fail-'))
    const target = path.join(root, 'install')
    try {
      const liveBody = '{"modules":["live"]}\n'
      mkdirSync(path.join(target, 'src'), { recursive: true })
      mkdirSync(path.join(target, 'media'), { recursive: true })
      writeFileSync(path.join(target, 'starforge.modules.json'), liveBody)
      writeFileSync(path.join(target, 'src', 'app.ts'), 'export const live = "old"\n')
      writeFileSync(path.join(target, 'media', 'photo.jpg'), 'keep-upload')
      const calls: string[] = []
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: { modules: ['notice-bar'] },
        runners: {
          modulesSync: () => {},
          build: () => {},
          migrate: () => {
            calls.push('migrate')
            throw new Error('migrate failed')
          },
          stopService: () => {
            calls.push('stop')
          },
          startService: () => {
            calls.push('start')
          },
        },
      })
      assert.equal(ran.ok, false)
      assert.match(ran.detail, /migrate failed/)
      assert.deepEqual(calls, ['stop', 'migrate', 'start'])
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(existsSync(releaseDirForTarget(target)), false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: start after exchange restores the live allowlist and keeps the failed tree', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-start-fail-'))
    const target = path.join(root, 'install')
    try {
      const liveBody = '{"modules":["live"]}\n'
      const next = { modules: ['notice-bar'] }
      const nextBody = `${JSON.stringify(next, null, 2)}\n`
      mkdirSync(path.join(target, 'src'), { recursive: true })
      mkdirSync(path.join(target, 'media'), { recursive: true })
      mkdirSync(path.join(target, '.starforge'), { recursive: true })
      writeFileSync(path.join(target, 'starforge.modules.json'), liveBody)
      writeFileSync(path.join(target, 'src', 'app.ts'), 'export const live = "old"\n')
      writeFileSync(path.join(target, 'media', 'photo.jpg'), 'keep-upload')
      writeFileSync(path.join(target, '.starforge', 'note'), 'keep-state')
      const logs: string[] = []
      let starts = 0
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: next,
        runners: {
          modulesSync: () => {},
          build: (cwd) => {
            writeFileSync(path.join(cwd, 'src', 'marker.txt'), 'release')
          },
          migrate: () => {},
          stopService: () => {},
          startService: () => {
            starts += 1
            throw new Error('start failed')
          },
          log: (message) => {
            logs.push(message)
          },
        },
      })
      const failedDir = failedDirForTarget(target)
      assert.equal(ran.ok, false)
      assert.match(ran.detail, /start failed/)
      assert.equal(starts, 2)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
      assert.equal(readFileSync(path.join(failedDir, 'starforge.modules.json'), 'utf8'), nextBody)
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(existsSync(path.join(target, 'src', 'marker.txt')), false)
      assert.equal(readFileSync(path.join(failedDir, 'src', 'marker.txt'), 'utf8'), 'release')
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(existsSync(path.join(failedDir, 'media')), false)
      assert.equal(readFileSync(path.join(target, '.starforge', 'note'), 'utf8'), 'keep-state')
      assert.equal(existsSync(path.join(failedDir, '.starforge')), false)
      assert.equal(existsSync(releaseDirForTarget(target)), false)
      assert.equal(existsSync(path.join(previousDirForTarget(target), 'src')), false)
      assert.ok(logs.some((line) => /previous tree/i.test(line)))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('modules-apply failure matrix', () => {
  function killBuild(cwd: string): never {
    mkdirSync(path.join(cwd, 'src'), { recursive: true })
    writeFileSync(path.join(cwd, 'src', 'partial.txt'), 'half')
    const killed = spawnSync(
      process.execPath,
      ['-e', 'process.kill(process.pid, "SIGKILL")'],
      { cwd, encoding: 'utf8' },
    )
    if (killed.status === 0 && !killed.signal) {
      throw new Error('build child exited 0')
    }
    const how = killed.signal
      ? `killed by ${killed.signal}`
      : `killed (exit ${killed.status ?? 'unknown'})`
    throw new Error(`build ${how}`)
  }

  function writeIdentity(dir: string, buildId: string, modules: string[]): void {
    const folder = path.join(dir, 'src', 'generated')
    mkdirSync(folder, { recursive: true })
    writeFileSync(
      path.join(folder, 'install-identity.json'),
      `${JSON.stringify({ buildId, modules })}\n`,
      'utf8',
    )
  }

  function progressState(root: string): string {
    const body = JSON.parse(readFileSync(modulesTaskProgressPath(root), 'utf8')) as {
      state?: string
    }
    return body.state ?? ''
  }

  function liveTree(target: string, body: string): void {
    mkdirSync(path.join(target, 'src'), { recursive: true })
    mkdirSync(path.join(target, 'media'), { recursive: true })
    mkdirSync(path.join(target, '.starforge'), { recursive: true })
    writeFileSync(path.join(target, 'starforge.modules.json'), body)
    writeFileSync(path.join(target, 'src', 'app.ts'), 'export const live = "old"\n')
    writeFileSync(path.join(target, 'media', 'photo.jpg'), 'keep-upload')
    writeFileSync(path.join(target, '.starforge', 'note'), 'keep-state')
  }

  it('pass: build cwd is .release and the live allowlist is unchanged until the rename', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-until-rename-'))
    const target = path.join(root, 'install')
    try {
      const liveBody = '{"modules":["live"]}\n'
      const next = { modules: ['notice-bar'] }
      const nextBody = `${JSON.stringify(next, null, 2)}\n`
      liveTree(target, liveBody)
      const releaseDir = releaseDirForTarget(target)
      const steps = planModulesApplySteps()
      assert.equal(steps.find((step) => step.phase === 'build')?.cwd, 'release')
      const seen: { phase: string; body: string }[] = []
      const ran = await runStagedPackApply({
        targetDir: target,
        steps,
        nextAllowlist: next,
        onPhase: (phase) => {
          seen.push({
            phase,
            body: readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'),
          })
        },
        runners: {
          modulesSync: (cwd) => {
            assert.equal(cwd, releaseDir)
          },
          build: (cwd) => {
            assert.equal(cwd, releaseDir)
            assert.equal(cwd.endsWith('.release'), true)
            assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
            assert.equal(readFileSync(path.join(cwd, 'starforge.modules.json'), 'utf8'), nextBody)
          },
          migrate: () => {},
          stopService: () => {},
          startService: () => {},
        },
      })
      assert.equal(ran.ok, true)
      const renameAt = seen.findIndex((row) => row.phase === 'exchange')
      assert.ok(renameAt > seen.findIndex((row) => row.phase === 'build'))
      for (const row of seen.slice(0, renameAt + 1)) {
        assert.equal(row.body, liveBody, row.phase)
      }
      const started = seen.find((row) => row.phase === 'start-service')
      assert.equal(started?.body, nextBody)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), nextBody)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: a killed build deletes .release, does not stop, and leaves the live allowlist', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-kill-build-'))
    const target = path.join(root, 'install')
    try {
      const liveBody = '{"modules":["live"]}\n'
      liveTree(target, liveBody)
      const failedDir = failedDirForTarget(target)
      mkdirSync(failedDir, { recursive: true })
      writeFileSync(path.join(failedDir, 'old-diagnosis.txt'), 'stale')
      const calls: string[] = []
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: { modules: ['notice-bar'] },
        progress: { rootDir: target, action: 'install', target: 'notice-bar' },
        runners: {
          modulesSync: (cwd) => {
            assert.equal(cwd.endsWith('.release'), true)
          },
          build: (cwd) => {
            calls.push('build')
            killBuild(cwd)
          },
          migrate: () => {
            calls.push('migrate')
          },
          stopService: () => {
            calls.push('stop')
          },
          startService: () => {
            calls.push('start')
          },
        },
      })
      assert.equal(ran.ok, false)
      assert.match(ran.detail, /killed/)
      assert.deepEqual(calls, ['build'])
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(existsSync(path.join(target, 'src', 'partial.txt')), false)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(existsSync(releaseDirForTarget(target)), false)
      assert.equal(readFileSync(path.join(failedDir, 'old-diagnosis.txt'), 'utf8'), 'stale')
      assert.equal(progressState(target), 'failed')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: migrate after stop starts the old service and does not write .failed', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-migrate-matrix-'))
    const target = path.join(root, 'install')
    try {
      const liveBody = '{"modules":["live"]}\n'
      liveTree(target, liveBody)
      const calls: string[] = []
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: { modules: ['notice-bar'] },
        progress: { rootDir: target, action: 'update', target: 'notice-bar' },
        runners: {
          modulesSync: () => {},
          build: (cwd) => {
            writeFileSync(path.join(cwd, 'src', 'partial.txt'), 'built')
          },
          migrate: () => {
            calls.push('migrate')
            throw new Error('migrate failed')
          },
          stopService: () => {
            calls.push('stop')
          },
          startService: () => {
            calls.push('start')
          },
        },
      })
      assert.equal(ran.ok, false)
      assert.match(ran.detail, /migrate failed/)
      assert.deepEqual(calls, ['stop', 'migrate', 'start'])
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(existsSync(path.join(target, 'src', 'partial.txt')), false)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(readFileSync(path.join(target, '.starforge', 'note'), 'utf8'), 'keep-state')
      assert.equal(existsSync(releaseDirForTarget(target)), false)
      assert.equal(existsSync(previousDirForTarget(target)), false)
      assert.equal(existsSync(failedDirForTarget(target)), false)
      assert.equal(progressState(target), 'failed')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: health timeout after start puts the previous tree back and keeps .failed', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-health-timeout-'))
    const target = path.join(root, 'install')
    try {
      const liveBody = '{"modules":["live"]}\n'
      const next = { modules: ['notice-bar'] }
      const nextBody = `${JSON.stringify(next, null, 2)}\n`
      liveTree(target, liveBody)
      let starts = 0
      const ran = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: next,
        requireInstallIdentity: true,
        progress: { rootDir: target, action: 'install', target: 'notice-bar' },
        confirmIdentity: async () => ({
          ok: false,
          detail: `${INSTALL_IDENTITY_TIMEOUT} (build id mismatch)`,
        }),
        runners: {
          modulesSync: () => {},
          build: (cwd) => {
            writeIdentity(cwd, 'build-new', ['notice-bar'])
            writeFileSync(path.join(cwd, 'src', 'marker.txt'), 'release')
          },
          migrate: () => {},
          stopService: () => {},
          startService: () => {
            starts += 1
          },
        },
      })
      const failedDir = failedDirForTarget(target)
      assert.equal(ran.ok, false)
      assert.match(ran.detail, new RegExp(INSTALL_IDENTITY_TIMEOUT))
      assert.equal(starts, 2)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(existsSync(path.join(target, 'src', 'marker.txt')), false)
      assert.equal(readFileSync(path.join(failedDir, 'src', 'marker.txt'), 'utf8'), 'release')
      assert.equal(readFileSync(path.join(failedDir, 'starforge.modules.json'), 'utf8'), nextBody)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(existsSync(path.join(failedDir, 'media')), false)
      assert.equal(readFileSync(path.join(target, '.starforge', 'note'), 'utf8'), 'keep-state')
      assert.equal(existsSync(path.join(previousDirForTarget(target), 'src')), false)
      assert.equal(existsSync(releaseDirForTarget(target)), false)
      assert.equal(progressState(target), 'failed')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('modules-apply refuses when another update is running', () => {
  it('fail: a held lock refuses apply before writeAllowlist or npm', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-lock-'))
    try {
      mkdirSync(path.join(root, '.starforge'), { recursive: true })
      const acquire = (lockPath: string) =>
        acquireUpdateLockExclusiveCreate(lockPath)
      const held = acquire(updateLockPath(root))
      assert.equal(held.ok, true)
      if (!held.ok) return

      const ids = ['product:media', 'product:forms']
      const previous = allowlistFile(ids)
      const plan = planModulesApply({
        action: 'install',
        id: 'notice-bar',
        check: check(),
        installedCoreVersion: '0.1.0',
        allowlistIds: ids,
        installedPackVersions: {
          '@seraxes/module-media': '1.0.0',
          '@seraxes/module-forms': '1.0.0',
        },
        allowlistFile: previous,
      })
      assert.equal(plan.ok, true)
      if (!plan.ok) return

      let wrote = false
      let npmStep = false
      try {
        const gated = await runModulesApplyIfSocketPresent({
          plan,
          previousAllowlist: previous,
          viewPackageVersion: async (_name, version) => version,
          installDir: root,
          acquireLock: acquire,
          socketPath: path.join(root, 'host.sock'),
          socketExists: () => true,
          runners: {
            snapshotAllowlist: () => Buffer.from(beforeAllowlist()),
            writeAllowlist: () => {
              wrote = true
            },
            restoreAllowlist: () => {},
            runStep: () => {
              npmStep = true
            },
          },
        })
        assert.equal(gated.ok, false)
        assert.equal(gated.wroteAllowlist, false)
        assert.match(gated.detail, /another update is running/i)
        assert.equal(wrote, false)
        assert.equal(npmStep, false)
      } finally {
        held.lock.release()
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }

    function beforeAllowlist(): string {
      return `${JSON.stringify(allowlistFile(['product:media', 'product:forms']), null, 2)}\n`
    }
  })

  it('success: a thrown apply failure releases the lock for the next acquire', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-lock-release-'))
    try {
      mkdirSync(path.join(root, '.starforge'), { recursive: true })
      const acquire = (lockPath: string) =>
        acquireUpdateLockExclusiveCreate(lockPath)
      await assert.rejects(
        () =>
          withInstallUpdateLock({
            installDir: root,
            acquire,
            run: () => {
              throw new Error('npm run build as starforge failed (exit 1)')
            },
          }),
        /build as starforge failed/,
      )
      const next = acquire(updateLockPath(root))
      assert.equal(next.ok, true)
      if (next.ok) next.lock.release()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: modules-apply throws on failure so lock cleanup still runs', () => {
    const source = readFileSync(path.join('scripts', 'modules-apply.mts'), 'utf8')
    assert.match(source, /Throw \(do not process\.exit\) so lock cleanup/)
    const failFn = source.slice(
      source.indexOf('function fail('),
      source.indexOf('function log('),
    )
    assert.match(failFn, /throw new ModulesApplyFailed/)
    assert.equal(failFn.includes('process.exit('), false)
  })
})

describe('modules-apply pack step order', () => {
  it('pass: pack steps build in .release, then stop, migrate, and exchange the allowlist', () => {
    const steps = planModulesApplySteps()
    assert.deepEqual(
      steps.map((s) => s.phase),
      [
        'copy-release',
        'write-allowlist',
        'modules-sync',
        'build',
        'stop-service',
        'db-migrate',
        'exchange',
        'start-service',
      ],
    )
    assert.equal(PACK_APPLY_MIGRATE_WINDOW, 'after-build-stopped')
    const build = steps.find((s) => s.phase === 'build')
    const sync = steps.find((s) => s.phase === 'modules-sync')
    const migrate = steps.find((s) => s.phase === 'db-migrate')
    assert.equal(build?.cwd, 'release')
    assert.equal(sync?.cwd, 'release')
    assert.equal(migrate?.cwd, 'release')
    assert.ok(steps[0]?.args.includes('--reflink=auto'))
    assert.ok(steps.find((s) => s.phase === 'write-allowlist')?.args.includes('starforge.modules.json'))
    assert.ok(steps.find((s) => s.phase === 'exchange')?.args.includes('include-allowlist'))
    assert.ok(steps.some((s) => s.args.includes('modules:sync')))
    assert.ok(steps.some((s) => s.args.includes('db:migrate')))
    assert.ok(steps.some((s) => s.args.includes('build')))
    assert.ok(steps.some((s) => s.phase === 'stop-service' && s.args.includes('stop')))
    assert.ok(steps.some((s) => s.phase === 'start-service' && s.args.includes('start')))
    assert.equal(steps.some((s) => s.args.includes('restart')), false)
    assert.ok(!steps.some((s) => s.args.includes('seed')))
    const phases = steps.map((s) => s.phase)
    assert.ok(phases.indexOf('build') < phases.indexOf('stop-service'))
    assert.ok(phases.indexOf('stop-service') < phases.indexOf('db-migrate'))
    assert.ok(phases.indexOf('db-migrate') < phases.indexOf('exchange'))
  })
})

describe('modules-apply registry pin gate', () => {
  it('pass: install of @seraxes/module-events@1.2.3 views the pin before writeAllowlist', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-pin-ok-'))
    try {
      const ids = ['product:media', 'product:forms']
      const previous = allowlistFile(ids, {
        'product:forms': {
          name: '@seraxes/module-forms',
          version: '1.0.0',
          localPath: 'packages/module-forms',
        },
      })
      const allowlistPath = path.join(root, 'starforge.modules.json')
      const beforeBody = `${JSON.stringify(previous, null, 2)}\n`
      writeFileSync(allowlistPath, beforeBody, 'utf8')

      const catalog = [
        ...CATALOG.filter((r) => r.id !== 'product:events'),
        row({
          id: 'product:events',
          label: 'Events',
          package: '@seraxes/module-events',
          version: '1.2.3',
          requires: ['product:forms'],
        }),
      ]
      const plan = planModulesApply({
        action: 'install',
        id: 'product:events',
        check: check({ catalog }),
        installedCoreVersion: '0.1.0',
        allowlistIds: ids,
        installedPackVersions: {
          '@seraxes/module-media': '1.0.0',
          '@seraxes/module-forms': '1.0.0',
        },
        allowlistFile: previous,
      })
      assert.equal(plan.ok, true)
      if (!plan.ok) return
      assert.equal(plan.writesAllowlist, true)

      const order: string[] = []
      const viewed: string[] = []
      const ran = await runModulesApplyPlan(
        plan,
        {
          ...applyRunners({
            allowlistPath,
            onWrite: () => {
              order.push('write')
            },
            onStep: () => {
              order.push('step')
            },
          }),
        },
        {
          previousAllowlist: previous,
          viewPackageVersion: async (name, version) => {
            order.push('view')
            viewed.push(`${name}@${version}`)
            return version
          },
        },
      )
      assert.equal(ran.ok, true)
      assert.deepEqual(viewed, ['@seraxes/module-events@1.2.3'])
      assert.ok(order.indexOf('view') < order.indexOf('write'))
      assert.ok(order.indexOf('write') < order.indexOf('step'))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: a forged @evil/x catalog row refuses the plan and leaves allowlist bytes unchanged', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-pin-evil-'))
    try {
      const ids = ['product:media', 'product:forms']
      const previous = allowlistFile(ids)
      const allowlistPath = path.join(root, 'starforge.modules.json')
      const beforeBody = `${JSON.stringify(previous, null, 2)}\n`
      writeFileSync(allowlistPath, beforeBody, 'utf8')

      const plan = planModulesApply({
        action: 'install',
        id: 'evil-pack',
        check: check({
          catalog: [
            ...CATALOG,
            row({
              id: 'evil-pack',
              label: 'Evil',
              package: '@evil/x',
              version: '1.0.0',
            }),
          ],
        }),
        installedCoreVersion: '0.1.0',
        allowlistIds: ids,
        installedPackVersions: {
          '@seraxes/module-media': '1.0.0',
          '@seraxes/module-forms': '1.0.0',
        },
        allowlistFile: previous,
      })
      assert.equal(plan.ok, false)
      assert.equal(plan.writesAllowlist, false)
      assert.match(plan.detail, /@evil\/x|package name/i)
      assert.equal('nextAllowlist' in plan, false)
      assert.equal(readFileSync(allowlistPath, 'utf8'), beforeBody)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: unpublished @seraxes/module-events@9.9.9 refuses before write and modules:sync', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-pin-unpub-'))
    try {
      const ids = ['product:media', 'product:forms']
      const previous = allowlistFile(ids, {
        'product:forms': {
          name: '@seraxes/module-forms',
          version: '1.0.0',
          localPath: 'packages/module-forms',
        },
      })
      const allowlistPath = path.join(root, 'starforge.modules.json')
      const beforeBody = `${JSON.stringify(previous, null, 2)}\n`
      writeFileSync(allowlistPath, beforeBody, 'utf8')

      const catalog = [
        ...CATALOG.filter((r) => r.id !== 'product:events'),
        row({
          id: 'product:events',
          label: 'Events',
          package: '@seraxes/module-events',
          version: '9.9.9',
          requires: ['product:forms'],
        }),
      ]
      const plan = planModulesApply({
        action: 'install',
        id: 'product:events',
        check: check({ catalog }),
        installedCoreVersion: '0.1.0',
        allowlistIds: ids,
        installedPackVersions: {
          '@seraxes/module-media': '1.0.0',
          '@seraxes/module-forms': '1.0.0',
        },
        allowlistFile: previous,
      })
      assert.equal(plan.ok, true)
      if (!plan.ok) return

      let wrote = false
      let syncCalled = false
      const ran = await runModulesApplyPlan(
        plan,
        {
          snapshotAllowlist: () => readFileSync(allowlistPath),
          writeAllowlist: () => {
            wrote = true
          },
          restoreAllowlist: () => {},
          runStep: (step) => {
            if (step.phase === 'modules-sync') syncCalled = true
          },
        },
        {
          previousAllowlist: previous,
          viewPackageVersion: async (name, version) => {
            throw new Error(
              `npm view ${name}@${version} version failed: not published`,
            )
          },
        },
      )
      assert.equal(ran.ok, false)
      assert.equal(wrote, false)
      assert.equal(syncCalled, false)
      assert.equal(ran.restoredAllowlist, false)
      assert.equal(readFileSync(allowlistPath, 'utf8'), beforeBody)
      assert.match(ran.detail, /not published|npm view/i)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('modules-apply core floor', () => {
  const releasePhases = [
    'copy-release',
    'write-allowlist',
    'modules-sync',
    'build',
    'stop-service',
    'db-migrate',
    'exchange',
    'start-service',
  ]

  function withCore(id: string, core: string | undefined): ModuleCatalogRow[] {
    return CATALOG.map((entry) => {
      if (entry.id !== id) return entry
      if (core === undefined) return entry
      return { ...entry, core }
    })
  }

  function planNoticeInstall(installedCoreVersion: string, core?: string) {
    const ids = ['product:media', 'product:forms']
    return planModulesApply({
      action: 'install',
      id: 'notice-bar',
      check: check({ catalog: withCore('notice-bar', core) }),
      installedCoreVersion,
      allowlistIds: ids,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
      },
      allowlistFile: allowlistFile(ids),
    })
  }

  function planEventsUpdate(installedCoreVersion: string, core?: string) {
    const ids = ['product:media', 'product:forms', 'product:events']
    return planModulesApply({
      action: 'update',
      id: 'product:events',
      check: check({ catalog: withCore('product:events', core) }),
      installedCoreVersion,
      allowlistIds: ids,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-events': '1.0.0',
      },
      allowlistFile: allowlistFile(ids, {
        'product:events': {
          name: '@seraxes/module-events',
          version: '1.0.0',
          localPath: 'packages/module-events',
        },
      }),
    })
  }

  it('pass: install proceeds when installed Core satisfies the core range', () => {
    for (const installed of ['1.4.0', '1.9.9']) {
      const plan = planNoticeInstall(installed, '^1.4.0')
      assert.equal(plan.ok, true, installed)
      if (!plan.ok) return
      assert.equal(plan.writesAllowlist, true)
      assert.deepEqual(
        plan.steps.map((step) => step.phase),
        releasePhases,
      )
      assert.equal(
        plan.nextAllowlist.registryPackages?.['notice-bar']?.version,
        '1.2.0',
      )
    }
  })

  it('pass: update proceeds when the catalog row omits core', () => {
    const plan = planEventsUpdate('0.1.0')
    assert.equal(plan.ok, true)
    if (!plan.ok) return
    assert.equal(plan.writesAllowlist, true)
    assert.equal(
      plan.nextAllowlist.registryPackages?.['product:events']?.version,
      '2.0.0',
    )
    assert.deepEqual(
      plan.steps.map((step) => step.phase),
      releasePhases,
    )
  })

  it('pass: update proceeds when a 0.x caret matches the installed Core', () => {
    const plan = planEventsUpdate('0.1.46', '^0.1.0')
    assert.equal(plan.ok, true)
    if (!plan.ok) return
    assert.equal(plan.writesAllowlist, true)
  })

  it('fail: the core-floor refuse happens before the release exists', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-floor-release-'))
    const target = path.join(root, 'install')
    try {
      const ids = ['product:media', 'product:forms', 'product:events']
      const liveBody = `${JSON.stringify(allowlistFile(ids), null, 2)}\n`
      mkdirSync(target, { recursive: true })
      writeFileSync(path.join(target, 'starforge.modules.json'), liveBody)
      const plan = planEventsUpdate('0.1.46', '^1.4.0')
      assert.equal(plan.ok, false)
      if (plan.ok) return
      assert.equal(plan.writesAllowlist, false)
      assert.deepEqual(plan.steps, [])
      assert.equal(existsSync(releaseDirForTarget(target)), false)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), liveBody)
      assert.match(plan.detail, /Update Core first/)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: update refuses when installed Core does not satisfy the core range', () => {
    const plan = planEventsUpdate('0.1.46', '^1.4.0')
    assert.equal(plan.ok, false)
    if (plan.ok) return
    assert.equal(plan.writesAllowlist, false)
    assert.deepEqual(plan.steps, [])
    assert.equal('nextAllowlist' in plan, false)
    assert.match(plan.detail, /0\.1\.46/)
    assert.match(plan.detail, /\^1\.4\.0/)
    assert.match(plan.detail, /Update Core first/)
  })

  it('fail: install refuses a present range the next Core major does not satisfy', () => {
    const plan = planNoticeInstall('2.0.0', '^1.4.0')
    assert.equal(plan.ok, false)
    if (plan.ok) return
    assert.equal(plan.writesAllowlist, false)
    assert.deepEqual(plan.steps, [])
    assert.match(plan.detail, /Update Core first/)
  })

  it('fail: a present core value that is not a semver range refuses', () => {
    const plan = planNoticeInstall('1.4.0', 'latest')
    assert.equal(plan.ok, false)
    if (plan.ok) return
    assert.equal(plan.writesAllowlist, false)
    assert.match(plan.detail, /semver range/)
  })

  it('fail: batch install refuses when the row core range is not satisfied', () => {
    const ids = ['product:media', 'product:forms']
    const plan = planModulesApplyBatch({
      ids: ['notice-bar'],
      check: check({ catalog: withCore('notice-bar', '^1.4.0') }),
      installedCoreVersion: '0.1.0',
      allowlistIds: ids,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
      },
      allowlistFile: allowlistFile(ids),
    })
    assert.equal(plan.ok, false)
    if (plan.ok) return
    assert.equal(plan.writesAllowlist, false)
    assert.equal(plan.id, 'batch')
    assert.match(plan.detail, /Refusing install/)
    assert.match(plan.detail, /Update Core first/)
  })

  it('fail: batch refuses before an allowlist write when one row misses the floor', () => {
    const ids = ['product:media', 'product:forms', 'product:events', 'notice-bar']
    const plan = planModulesApplyBatch({
      ids: ['product:events', 'notice-bar'],
      check: check({ catalog: withCore('product:events', '^1.4.0') }),
      installedCoreVersion: '0.1.0',
      allowlistIds: ids,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-events': '1.0.0',
        '@seraxes/module-notice-bar': '1.0.0',
      },
      allowlistFile: allowlistFile(ids, {
        'product:events': {
          name: '@seraxes/module-events',
          version: '1.0.0',
          localPath: 'packages/module-events',
        },
        'notice-bar': {
          name: '@seraxes/module-notice-bar',
          version: '1.0.0',
          localPath: 'packages/module-notice-bar',
        },
      }),
    })
    assert.equal(plan.ok, false)
    if (plan.ok) return
    assert.equal(plan.writesAllowlist, false)
    assert.equal(plan.id, 'batch')
    assert.deepEqual(plan.steps, [])
    assert.match(plan.detail, /Update Core first/)
  })

  it('pass: batch proceeds when each row core range is satisfied', () => {
    const ids = ['product:media', 'product:forms', 'product:events', 'notice-bar']
    const catalog = CATALOG.map((entry) =>
      entry.id === 'product:events' || entry.id === 'notice-bar'
        ? { ...entry, core: '^0.1.0' }
        : entry,
    )
    const plan = planModulesApplyBatch({
      ids: ['product:events', 'notice-bar'],
      check: check({ catalog }),
      installedCoreVersion: '0.1.40',
      allowlistIds: ids,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-events': '1.0.0',
        '@seraxes/module-notice-bar': '1.0.0',
      },
      allowlistFile: allowlistFile(ids, {
        'product:events': {
          name: '@seraxes/module-events',
          version: '1.0.0',
          localPath: 'packages/module-events',
        },
        'notice-bar': {
          name: '@seraxes/module-notice-bar',
          version: '1.0.0',
          localPath: 'packages/module-notice-bar',
        },
      }),
    })
    assert.equal(plan.ok, true)
    if (!plan.ok) return
    assert.equal(plan.writesAllowlist, true)
    assert.deepEqual(
      plan.steps.map((step) => step.phase),
      releasePhases,
    )
    assert.equal(plan.nextAllowlist.registryPackages?.['product:events']?.version, '2.0.0')
  })

  it('pass: remove does not consult the core range', () => {
    const ids = ['product:media', 'product:forms', 'notice-bar']
    const plan = planModulesApply({
      action: 'remove',
      id: 'notice-bar',
      check: check({ catalog: withCore('notice-bar', '^9.0.0') }),
      installedCoreVersion: '0.1.0',
      allowlistIds: ids,
      installedPackVersions: {
        '@seraxes/module-media': '1.0.0',
        '@seraxes/module-forms': '1.0.0',
        '@seraxes/module-notice-bar': '1.2.0',
      },
      allowlistFile: allowlistFile(ids, {
        'notice-bar': {
          name: '@seraxes/module-notice-bar',
          version: '1.2.0',
          localPath: 'packages/module-notice-bar',
        },
      }),
    })
    assert.equal(plan.ok, true)
    if (!plan.ok) return
    assert.equal(plan.writesAllowlist, true)
    assert.equal(plan.action, 'remove')
  })
})

describe('modules-apply Core update', () => {
  it('pass: downloads before stop, keeps env and media/, does not call modules:sync', () => {
    const steps = planModulesCoreUpdateSteps({
      targetDir: '/var/www/starforge',
      extractDir: '/tmp/starforge-core-update-extract',
      stableVersion: '0.2.0',
    })
    assert.equal(steps[0]?.phase, 'download-core')
    assert.equal(downloadComesBeforeStop(steps), true)
    const download = steps.find((s) => s.kind === 'npm-pack-extract')
    assert.ok(download?.args.includes('@seraxes/core@0.2.0'))
    assert.equal(
      download?.args.some((arg) => arg === '@seraxes/core'),
      false,
    )
    assert.equal(coreUpdateSkipsModulesSync(steps), true)
    assert.ok(!steps.some((s) => s.phase === 'modules-sync'))
    const exchange = steps.find((s) => s.phase === 'exchange')
    assert.equal(exchange?.args.includes('include-allowlist'), false)
    assert.ok(steps.some((s) => s.phase === 'db-migrate'))
    assert.ok(steps.some((s) => s.phase === 'build'))
    assert.ok(steps.some((s) => s.phase === 'start-service'))

    const existing = validEnvValues()
    const preserved = planUpdatePreservation({
      envFileExists: true,
      existingContents: formatEnvFile(existing),
      mediaDirExists: true,
      nextValues: validEnvValues({
        PAYLOAD_SECRET: 'z'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-payload',
      }),
    })
    assert.equal(preserved.ok, true)
    assert.equal(preserved.plan?.touchesEnvFile, false)
    assert.equal(preserved.plan?.touchesMedia, false)
    assert.equal(preserved.plan?.mediaDirName, MEDIA_DIR_NAME)
    assert.equal(preserved.plan?.createsOwner, false)
    assert.equal(preserved.plan?.runsSeed, false)
    assert.equal(preserved.plan?.usesGit, false)
  })
})
