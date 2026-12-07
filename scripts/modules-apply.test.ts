/**
 * Settings → Modules apply unit tests (M5).
 * Injected runners / socket — no live systemd, GitHub, or allowlist writes.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { ModuleCatalogRow } from './lib/module-catalog.mts'
import type { ModulesCheckResult } from './lib/modules-check.mts'
import {
  coreUpdateSkipsModulesSync,
  executeModulesApplyIfSocketPresent,
  planModulesApply,
  planModulesApplySteps,
  planModulesCoreUpdateSteps,
  planUpdatePreservation,
  runModulesApplyIfSocketPresent,
  type ModulesApplyAllowlistFile,
} from './lib/modules-apply.mts'
import {
  downloadComesBeforeStop,
  MEDIA_DIR_NAME,
} from './lib/install-update.mts'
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

describe('modules-apply install adds requires', () => {
  it('pass: install of events adds product:forms to the allowlist plan', () => {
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

describe('modules-apply missing socket does not write', () => {
  it('fail: a missing host socket refuses before writeAllowlist', async () => {
    const ids = ['product:media', 'product:forms']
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
      allowlistFile: allowlistFile(ids),
    })
    assert.equal(plan.ok, true)
    if (!plan.ok) return

    let wrote = false
    const gated = await runModulesApplyIfSocketPresent({
      plan,
      socketPath: '/tmp/starforge-missing-host.sock',
      socketExists: () => false,
      runners: {
        writeAllowlist: () => {
          wrote = true
        },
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

describe('modules-apply Core update', () => {
  it('pass: downloads before stop, keeps env and media/, does not call modules:sync', () => {
    const steps = planModulesCoreUpdateSteps({
      targetDir: '/var/www/starforge',
      extractDir: '/tmp/starforge-core-update-extract',
      stableVersion: '0.2.0',
    })
    assert.equal(steps[0]?.phase, 'download-core')
    assert.equal(downloadComesBeforeStop(steps), true)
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
