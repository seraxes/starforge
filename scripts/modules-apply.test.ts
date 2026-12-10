/**
 * Settings → Modules apply unit tests (M5).
 * Injected runners / socket — no live systemd, GitHub, or allowlist writes.
 */
import assert from 'node:assert/strict'
import {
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
  loadEnvForNpmFromFiles,
  MEDIA_DIR_NAME,
} from './lib/install-update.mts'
import {
  acquireUpdateLockExclusiveCreate,
  updateLockPath,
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
    BETTER_AUTH_URL: 'https://example.com',
    NEXT_PUBLIC_APP_URL: 'https://example.com',
    STARFORGE_TRUSTED_PROXY_HOPS: '1',
    STARFORGE_ADMIN_EMAILS: 'owner@example.com',
    STARFORGE_DEVELOPER_ADMIN_EMAILS: 'owner@example.com',
    ...overrides,
  }
}

describe('modules-apply batch pass', () => {
  it('pass: two updates share one sync, build, and restart', () => {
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
    assert.equal(plan.steps.length, 4)
    assert.equal(plan.steps[0]?.phase, 'modules-sync')
    assert.equal(plan.steps[2]?.phase, 'build')
    assert.equal(plan.steps[3]?.phase, 'restart')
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

describe('modules-apply restores allowlist after step failure', () => {
  it('fail: after writeAllowlist a thrown step restores the pre-write bytes', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-apply-rollback-'))
    try {
      const ids = ['product:media', 'product:forms']
      const allowlistPath = path.join(root, 'starforge.modules.json')
      const previous = allowlistFile(ids)
      const beforeBody = `${JSON.stringify(previous, null, 2)}\n`
      writeFileSync(allowlistPath, beforeBody, 'utf8')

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
      const ran = await runModulesApplyPlan(
        plan,
        {
          ...applyRunners({
            allowlistPath,
            onWrite: () => {
              wrote = true
            },
            onStep: () => {
              throw new Error('modules:sync failed in fixture')
            },
          }),
        },
        {
          previousAllowlist: previous,
          viewPackageVersion: async (_name, version) => version,
        },
      )
      assert.equal(wrote, true)
      assert.equal(ran.ok, false)
      assert.equal(ran.restoredAllowlist, true)
      assert.equal(readFileSync(allowlistPath, 'utf8'), beforeBody)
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
})

describe('modules-apply pack step order', () => {
  it('pass: pack steps are sync, migrate, build, restart', () => {
    const steps = planModulesApplySteps()
    assert.deepEqual(
      steps.map((s) => s.phase),
      ['modules-sync', 'db-migrate', 'build', 'restart'],
    )
    assert.ok(steps[0]?.args.includes('modules:sync'))
    assert.ok(steps[1]?.args.includes('db:migrate'))
    assert.ok(steps[2]?.args.includes('build'))
    assert.ok(steps[3]?.args.includes('restart'))
    assert.ok(!steps.some((s) => s.args.includes('seed')))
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
