/**
 * Installer update step unit tests (I5).
 * Injected plans/values — no live GitHub Packages, systemd, or /etc writes.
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
import { describe, it } from 'node:test'
import path from 'node:path'

import { CORE_PACKAGE_NAME } from './lib/pack-core-package.mts'
import {
  MIN_SIGNING_SECRET_LENGTH,
  formatEnvFile,
  type InstallSecrets,
  type StarforgeEnvValues,
} from './lib/install-core.mts'
import {
  MEDIA_DIR_NAME,
  SYSTEMD_UNIT_NAME,
  assertUnpackedCoreVersion,
  assertUpdateDoesNotRunSeed,
  assertUpdateHasNoGit,
  decideAfterDownloadFailure,
  decideAfterDownloadSuccess,
  downloadComesBeforeStop,
  exchangeReleaseIntoLive,
  failedDirForTarget,
  loadEnvForNpmFromFiles,
  mediaPathForTarget,
  parseInstallUpdateArgs,
  pinnedCorePackageArg,
  planModulesCoreUpdatePostDownload,
  planModulesCoreUpdateSteps,
  planUpdatePostDownload,
  planUpdatePreservation,
  planUpdateSteps,
  decideServiceSpawn,
  previousDirForTarget,
  releaseDirForTarget,
  resolveCoreVersionToPack,
  restoreLiveFromPrevious,
  runStagedCoreUpdate,
  updateStepsUseGit,
  verifyUnpackedVersionComesBeforeStop,
  withInstallUpdateLock,
} from './lib/install-update.mts'
import {
  acquireUpdateLockExclusiveCreate,
  acquireUpdateLockFlock,
  updateLockPath,
} from './lib/install-update-lock.mts'
import { INSTALL_IDENTITY_TIMEOUT } from './lib/install-health.mts'
import { applyCoreUnpack, pinnedPackInstallArgs } from './lib/install-unpack.mts'
import { planModulesApplySteps } from './lib/modules-apply.mts'
import { modulesTaskProgressPath } from './lib/modules-task-progress.mts'
import { runStagedPackApply } from './lib/pack-apply-release.mts'

function validSecrets(): InstallSecrets {
  return {
    payloadSecret: 'a'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-payload',
    betterAuthSecret: 'b'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-better',
    payCredentialsKey: 'c'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-paycred',
    serverActionsEncryptionKey: 'd'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-actions',
  }
}

function validEnvValues(overrides: Partial<StarforgeEnvValues> = {}): StarforgeEnvValues {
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

describe('install-update failed download does not stop the service', () => {
  it('fail: download gate leaves the site up and does not stop the service', () => {
    const gate = decideAfterDownloadFailure('npm pack failed: 401 Unauthorized')
    assert.equal(gate.downloadOk, false)
    assert.equal(gate.stopService, false)
    assert.equal(gate.continueUpdate, false)
    assert.equal(gate.leavesSiteUp, true)
    assert.match(gate.detail, /401|failed/i)
  })

  it('pass: download is planned before any stop-service step', () => {
    const steps = planUpdateSteps({
      targetDir: '/var/www/starforge',
      extractDir: '/tmp/extract',
    })
    assert.equal(steps[0]?.phase, 'download-core')
    assert.equal(downloadComesBeforeStop(steps), true)
    const stopIdx = steps.findIndex((s) => s.phase === 'stop-service')
    assert.ok(stopIdx > 0)
    assert.ok(!steps.slice(0, stopIdx).some((s) => s.phase === 'stop-service'))
  })

  it('fail detector: a plan that stops before download is rejected by ordering check', () => {
    const bad = [
      { phase: 'stop-service' as const, kind: 'systemctl-stop', args: ['systemctl', 'stop'] },
      { phase: 'download-core' as const, kind: 'npm-pack-extract', args: ['npm', 'pack'] },
    ]
    assert.equal(downloadComesBeforeStop(bad), false)
  })
})

describe('install-update pins core to the stable package.json version', () => {
  it('pass: stable 0.2.0 packs @seraxes/core@0.2.0 and verifies before stop', () => {
    const body = JSON.stringify({ name: 'starforge', version: '0.2.0' })
    const resolved = resolveCoreVersionToPack(body)
    assert.equal(resolved.ok, true)
    assert.equal(resolved.version, '0.2.0')

    const packArg = pinnedCorePackageArg(CORE_PACKAGE_NAME, resolved.version!)
    assert.equal(packArg, '@seraxes/core@0.2.0')
    assert.equal(packArg.includes('@seraxes/core@'), true)
    assert.notEqual(packArg, CORE_PACKAGE_NAME)

    const steps = planModulesCoreUpdateSteps({
      targetDir: '/var/www/starforge',
      extractDir: '/tmp/extract',
      stableVersion: '0.2.0',
    })
    const download = steps.find((s) => s.kind === 'npm-pack-extract')
    assert.ok(download)
    assert.ok(download.args.includes('@seraxes/core@0.2.0'))
    assert.equal(
      download.args.some((arg) => arg === '@seraxes/core' || arg === CORE_PACKAGE_NAME),
      false,
    )
    assert.equal(verifyUnpackedVersionComesBeforeStop(steps), true)

    const verified = assertUnpackedCoreVersion(
      JSON.stringify({ name: CORE_PACKAGE_NAME, version: '0.2.0' }),
      '0.2.0',
    )
    assert.equal(verified.ok, true)
  })

  it('fail: unpacked 0.1.0 when requested 0.2.0 is a download failure; site stays up', () => {
    const verified = assertUnpackedCoreVersion(
      JSON.stringify({ name: CORE_PACKAGE_NAME, version: '0.1.0' }),
      '0.2.0',
    )
    assert.equal(verified.ok, false)
    assert.match(verified.detail, /0\.1\.0|0\.2\.0/)
    const gate = decideAfterDownloadFailure(verified.detail)
    assert.equal(gate.downloadOk, false)
    assert.equal(gate.stopService, false)
    assert.equal(gate.continueUpdate, false)
    assert.equal(gate.leavesSiteUp, true)
  })

  it('fail: missing or non-semver stable version is refused the same way', () => {
    const missing = resolveCoreVersionToPack(JSON.stringify({ name: 'starforge' }))
    assert.equal(missing.ok, false)
    const missingGate = decideAfterDownloadFailure(missing.detail)
    assert.equal(missingGate.stopService, false)
    assert.equal(missingGate.leavesSiteUp, true)

    const bad = resolveCoreVersionToPack(
      JSON.stringify({ name: 'starforge', version: 'latest' }),
    )
    assert.equal(bad.ok, false)
    assert.match(bad.detail, /semver|version/i)
    const badGate = decideAfterDownloadFailure(bad.detail)
    assert.equal(badGate.stopService, false)
    assert.equal(badGate.leavesSiteUp, true)
  })
})

describe('install-update success leaves env and media unchanged', () => {
  it('pass: successful update preserves env file, media/, and the three secrets', () => {
    const existing = validEnvValues({
      PAYLOAD_SECRET: 'first-payload-secret-value-32chars!!',
      BETTER_AUTH_SECRET: 'first-better-auth-secret-32chars!!!',
      SF_PAY_CREDENTIALS_KEY: 'first-pay-credentials-key-32chars!!!!',
    })
    const existingBody = formatEnvFile(existing)
    const wouldBeNext = validEnvValues({
      PAYLOAD_SECRET: 'second-payload-secret-value-32chars!',
      BETTER_AUTH_SECRET: 'second-better-auth-secret-32chars!!',
      SF_PAY_CREDENTIALS_KEY: 'second-pay-credentials-key-32chars!!!',
      NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: 'e'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-replaced',
    })

    const preserved = planUpdatePreservation({
      envFileExists: true,
      existingContents: existingBody,
      mediaDirExists: true,
      nextValues: wouldBeNext,
    })
    assert.equal(preserved.ok, true)
    assert.equal(preserved.plan?.touchesEnvFile, false)
    assert.equal(preserved.plan?.touchesMedia, false)
    assert.equal(preserved.plan?.replacesSecrets, false)
    assert.equal(preserved.plan?.envAction, 'skip')
    assert.equal(preserved.plan?.mediaDirName, MEDIA_DIR_NAME)
    assert.equal(
      preserved.plan?.keptSecrets.payloadSecret,
      existing.PAYLOAD_SECRET,
    )
    assert.equal(
      preserved.plan?.keptSecrets.betterAuthSecret,
      existing.BETTER_AUTH_SECRET,
    )
    assert.equal(
      preserved.plan?.keptSecrets.payCredentialsKey,
      existing.SF_PAY_CREDENTIALS_KEY,
    )
    assert.equal(
      preserved.plan?.keptSecrets.serverActionsEncryptionKey,
      existing.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY,
    )
    assert.notEqual(
      preserved.plan?.keptSecrets.payloadSecret,
      wouldBeNext.PAYLOAD_SECRET,
    )
    assert.notEqual(
      preserved.plan?.keptSecrets.serverActionsEncryptionKey,
      wouldBeNext.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY,
    )

    const success = decideAfterDownloadSuccess()
    assert.equal(success.downloadOk, true)
    assert.equal(success.stopService, false)
    assert.equal(success.continueUpdate, true)
    assert.equal(success.leavesSiteUp, true)

    const post = planUpdatePostDownload()
    assert.deepEqual(post.orderedPhases, [
      'unpack-core',
      'npm-ci',
      'modules-sync',
      'build',
      'stop-service',
      'db-migrate',
      'exchange',
      'start-service',
    ])
    assert.equal(post.serviceUnit, SYSTEMD_UNIT_NAME)
    assert.equal(post.createsOwner, false)
    assert.equal(post.runsSeed, false)
    assert.equal(post.hasRollbackCommand, false)
    assert.equal(post.moduleSource, 'registry')

    assert.equal(
      mediaPathForTarget('/var/www/starforge'),
      path.join('/var/www/starforge', MEDIA_DIR_NAME),
    )
  })

  it('fail: missing env file refuses the update preservation plan', () => {
    const missing = planUpdatePreservation({
      envFileExists: false,
      existingContents: '',
      mediaDirExists: true,
    })
    assert.equal(missing.ok, false)
    assert.match(missing.detail, /env file/i)
  })
})

describe('install-update has no git command', () => {
  it('pass: planned steps never git clone or git pull', () => {
    const steps = planUpdateSteps({
      packageName: CORE_PACKAGE_NAME,
      targetDir: '/var/www/starforge',
      extractDir: '/tmp/extract',
    })
    assert.equal(updateStepsUseGit(steps), false)
    assert.equal(assertUpdateHasNoGit(steps).ok, true)
    assert.equal(assertUpdateDoesNotRunSeed(steps).ok, true)
    assert.ok(steps.some((s) => s.phase === 'download-core'))
    assert.ok(
      steps.some(
        (s) =>
          s.phase === 'download-core' &&
          s.args.includes('npm') &&
          s.args.includes('pack'),
      ),
    )
    assert.ok(!steps.some((s) => s.kind === 'git-clone' || s.kind === 'git-pull'))
  })

  it('fail detector: injected git pull/clone is refused', () => {
    assert.equal(
      updateStepsUseGit([
        {
          phase: 'download-core',
          kind: 'git-pull',
          args: ['git', 'pull'],
        },
      ]),
      true,
    )
    assert.equal(
      assertUpdateHasNoGit([
        {
          phase: 'unpack-core',
          kind: 'exec',
          args: ['git', 'clone', 'https://example.com/repo.git'],
        },
      ]).ok,
      false,
    )
    assert.equal(
      assertUpdateDoesNotRunSeed([
        {
          phase: 'build',
          kind: 'npm-run',
          args: ['npm', 'run', 'seed'],
        },
      ]).ok,
      false,
    )
  })
})

describe('install-update three secrets stay the same', () => {
  it('pass: preservation keeps prior secrets even when next values differ', () => {
    const first = validEnvValues()
    const body = formatEnvFile(first)
    const second = validEnvValues({
      PAYLOAD_SECRET: 'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz-payload',
      BETTER_AUTH_SECRET: 'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy-better',
      SF_PAY_CREDENTIALS_KEY: 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx-paycred',
      NEXT_SERVER_ACTIONS_ENCRYPTION_KEY: 'e'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-replaced',
    })
    const plan = planUpdatePreservation({
      envFileExists: true,
      existingContents: body,
      mediaDirExists: true,
      nextValues: second,
    })
    assert.equal(plan.ok, true)
    assert.equal(plan.plan?.replacesSecrets, false)
    assert.equal(plan.plan?.keptSecrets.payloadSecret, first.PAYLOAD_SECRET)
    assert.equal(plan.plan?.keptSecrets.betterAuthSecret, first.BETTER_AUTH_SECRET)
    assert.equal(plan.plan?.keptSecrets.payCredentialsKey, first.SF_PAY_CREDENTIALS_KEY)
    assert.equal(
      plan.plan?.keptSecrets.serverActionsEncryptionKey,
      first.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY,
    )
    assert.notEqual(plan.plan?.keptSecrets.payloadSecret, second.PAYLOAD_SECRET)
    assert.notEqual(plan.plan?.keptSecrets.betterAuthSecret, second.BETTER_AUTH_SECRET)
    assert.notEqual(plan.plan?.keptSecrets.payCredentialsKey, second.SF_PAY_CREDENTIALS_KEY)
  })

  it('fail: env missing a secret is refused', () => {
    const incomplete = formatEnvFile(
      validEnvValues({
        PAYLOAD_SECRET: '',
      }),
    )
    // formatEnvFile still writes the empty value; plan must refuse empty secrets.
    const plan = planUpdatePreservation({
      envFileExists: true,
      existingContents: incomplete.replace(/^PAYLOAD_SECRET=.*$/m, 'PAYLOAD_SECRET='),
      mediaDirExists: true,
    })
    assert.equal(plan.ok, false)
    assert.match(plan.detail, /secret/i)
  })
})

describe('install-update unpack keeps the instance', () => {
  const instanceAllowlist = {
    flavor: 'custom',
    modules: ['product:pages', 'product:events'],
    registryPackages: {
      'product:consent': {
        name: '@seraxes/module-consent',
        version: '0.1.0',
        localPath: 'packages/module-consent',
      },
      'product:events': {
        name: '@seraxes/module-events',
        version: '1.2.3',
        localPath: 'packages/module-events',
      },
    },
  }

  function writePackageTree(root: string): void {
    for (const dir of ['src', 'scripts', 'packages', 'public', 'media']) {
      mkdirSync(path.join(root, dir), { recursive: true })
    }
    writeFileSync(path.join(root, 'media', '.gitkeep'), '')
    writeFileSync(path.join(root, 'src', 'from-new-core.ts'), 'export const next = true\n')
    writeFileSync(
      path.join(root, 'package.json'),
      `${JSON.stringify({ name: '@seraxes/core', version: '0.2.0', dependencies: {} })}\n`,
    )
    writeFileSync(
      path.join(root, 'starforge.modules.json'),
      `${JSON.stringify({
        flavor: 'default',
        modules: ['product:pages'],
        registryPackages: {
          'product:events': {
            name: '@seraxes/module-events',
            version: '9.9.9',
          },
        },
      })}\n`,
    )
    writeFileSync(path.join(root, 'install.sh'), '#!/bin/bash\n')
  }

  it('pass: optional pack stays pinned, allowlist is unchanged, and a removed file is gone', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-unpack-'))
    const target = path.join(root, 'install')
    const packageDir = path.join(root, 'package')
    try {
      mkdirSync(path.join(target, 'src'), { recursive: true })
      mkdirSync(path.join(target, 'media'), { recursive: true })
      mkdirSync(path.join(target, 'node_modules', '@seraxes', 'module-events'), {
        recursive: true,
      })
      mkdirSync(path.join(target, '.starforge'), { recursive: true })
      const allowlistBody = `${JSON.stringify(instanceAllowlist, null, 2)}\n`
      writeFileSync(path.join(target, 'starforge.modules.json'), allowlistBody)
      writeFileSync(path.join(target, 'src', 'removed-in-core.ts'), 'export const stale = true\n')
      writeFileSync(path.join(target, 'media', 'photo.jpg'), 'keep-upload')
      writeFileSync(path.join(target, '.npmrc'), 'legacy-peer-deps=true\n')
      writeFileSync(path.join(target, '.starforge', 'note'), 'keep')
      writeFileSync(
        path.join(target, 'node_modules', '@seraxes', 'module-events', 'package.json'),
        `${JSON.stringify({ name: '@seraxes/module-events', version: '1.2.3' })}\n`,
      )
      writePackageTree(packageDir)

      const applied = applyCoreUnpack({ packageDir, targetDir: target })

      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), allowlistBody)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(readFileSync(path.join(target, '.npmrc'), 'utf8'), 'legacy-peer-deps=true\n')
      assert.equal(readFileSync(path.join(target, '.starforge', 'note'), 'utf8'), 'keep')
      assert.equal(
        readFileSync(
          path.join(target, 'node_modules', '@seraxes', 'module-events', 'package.json'),
          'utf8',
        ),
        `${JSON.stringify({ name: '@seraxes/module-events', version: '1.2.3' })}\n`,
      )
      assert.equal(existsFile(path.join(target, 'src', 'removed-in-core.ts')), false)
      assert.match(readFileSync(path.join(target, 'src', 'from-new-core.ts'), 'utf8'), /next/)
      assert.deepEqual(applied.reinstall, [
        { name: '@seraxes/module-events', version: '1.2.3' },
      ])
      const args = pinnedPackInstallArgs(applied.reinstall)
      assert.ok(args.includes('@seraxes/module-events@1.2.3'))
      assert.equal(args.some((arg) => arg.includes('9.9.9')), false)
      const writtenPkg = JSON.parse(readFileSync(path.join(target, 'package.json'), 'utf8')) as {
        version: string
      }
      assert.equal(writtenPkg.version, '0.2.0')

      const steps = planModulesCoreUpdateSteps({
        targetDir: target,
        extractDir: path.join(root, 'extract'),
      })
      const phases = steps.map((step) => step.phase)
      const ci = phases.indexOf('npm-ci')
      const reinstall = phases.indexOf('reinstall-pinned')
      const migrate = phases.indexOf('db-migrate')
      assert.ok(ci >= 0 && reinstall > ci && migrate > reinstall)
      assert.equal(phases.includes('modules-sync'), false)
      assert.ok(
        planModulesCoreUpdatePostDownload().orderedPhases.includes('reinstall-pinned'),
      )
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: a core package that carries uploads is refused before the instance changes', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-unpack-bad-'))
    const target = path.join(root, 'install')
    const packageDir = path.join(root, 'package')
    try {
      mkdirSync(path.join(target, 'src'), { recursive: true })
      const allowlistBody = `${JSON.stringify(instanceAllowlist, null, 2)}\n`
      writeFileSync(path.join(target, 'starforge.modules.json'), allowlistBody)
      writeFileSync(path.join(target, 'src', 'removed-in-core.ts'), 'export const stale = true\n')
      writePackageTree(packageDir)
      writeFileSync(path.join(packageDir, 'media', 'photo.jpg'), 'from-package')

      assert.throws(
        () => applyCoreUnpack({ packageDir, targetDir: target }),
        /media\/ must only contain \.gitkeep/,
      )
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), allowlistBody)
      assert.match(readFileSync(path.join(target, 'src', 'removed-in-core.ts'), 'utf8'), /stale/)
      assert.equal(existsFile(path.join(target, 'src', 'from-new-core.ts')), false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

function existsFile(filePath: string): boolean {
  try {
    readFileSync(filePath)
    return true
  } catch {
    return false
  }
}

describe('install-update argv', () => {
  it('pass: parses target/env/auth/package flags', () => {
    const parsed = parseInstallUpdateArgs([
      '--target-dir',
      '/var/www/starforge',
      '--env-file=/etc/starforge/starforge.env',
      '--npm-auth-file',
      '/etc/starforge/npm-token',
      '--core-package',
      '@seraxes/core',
    ])
    assert.equal(parsed.ok, true)
    assert.equal(parsed.targetDir, '/var/www/starforge')
    assert.equal(parsed.envFilePath, '/etc/starforge/starforge.env')
    assert.equal(parsed.npmAuthFilePath, '/etc/starforge/npm-token')
    assert.equal(parsed.corePackage, '@seraxes/core')
  })

  it('fail: token/password argv flags are refused', () => {
    const bad = parseInstallUpdateArgs(['--token', 'secret'])
    assert.equal(bad.ok, false)
  })
})

describe('install-update shared env loader', () => {
  it('pass: env file + token fill npm env from an empty process.env fixture', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-update-env-'))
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
      writeFileSync(tokenPath, 'ghp_test_token_for_update\n', 'utf8')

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

      const npmEnv = loaded.env
      assert.equal(
        npmEnv.DATABASE_URL,
        'postgresql://starforge:starforge@127.0.0.1:5432/starforge',
      )
      assert.equal(npmEnv.NEXT_PUBLIC_APP_URL, 'https://example.com')
      assert.equal(npmEnv.NODE_AUTH_TOKEN, 'ghp_test_token_for_update')
      assert.equal(npmEnv.STARFORGE_MODULE_SOURCE, 'registry')
      assert.equal(npmEnv.STARFORGE_SEEDING, undefined)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('install-update staged release', () => {
  const allowlistBody = `${JSON.stringify({
    flavor: 'custom',
    modules: ['product:pages'],
    registryPackages: {},
  })}\n`

  function writeLiveTree(target: string): void {
    for (const dir of ['src', 'scripts', 'packages', 'public', 'media', '.starforge']) {
      mkdirSync(path.join(target, dir), { recursive: true })
    }
    writeFileSync(path.join(target, 'starforge.modules.json'), allowlistBody)
    writeFileSync(path.join(target, 'src', 'app.ts'), 'export const live = "old"\n')
    writeFileSync(path.join(target, 'scripts', 'keep.ts'), 'export const scripts = true\n')
    writeFileSync(path.join(target, 'packages', 'keep.txt'), 'pkg\n')
    writeFileSync(path.join(target, 'public', 'keep.txt'), 'pub\n')
    writeFileSync(path.join(target, 'media', 'photo.jpg'), 'keep-upload')
    writeFileSync(path.join(target, 'package.json'), '{"name":"starforge","version":"0.1.0"}\n')
    writeFileSync(path.join(target, '.starforge', 'note'), 'keep-state')
  }

  function writePackageTree(packageDir: string): void {
    for (const dir of ['src', 'scripts', 'packages', 'public', 'media']) {
      mkdirSync(path.join(packageDir, dir), { recursive: true })
    }
    writeFileSync(path.join(packageDir, 'media', '.gitkeep'), '')
    writeFileSync(path.join(packageDir, 'src', 'app.ts'), 'export const live = "new"\n')
    writeFileSync(path.join(packageDir, 'scripts', 'next.ts'), 'export const scripts = "new"\n')
    writeFileSync(path.join(packageDir, 'packages', 'next.txt'), 'new-pkg\n')
    writeFileSync(path.join(packageDir, 'public', 'next.txt'), 'new-pub\n')
    writeFileSync(
      path.join(packageDir, 'package.json'),
      `${JSON.stringify({ name: '@seraxes/core', version: '0.2.0', dependencies: {} })}\n`,
    )
    writeFileSync(path.join(packageDir, 'npm-shrinkwrap.json'), '{"lockfileVersion":3}\n')
    writeFileSync(
      path.join(packageDir, 'starforge.modules.json'),
      `${JSON.stringify({ flavor: 'default', modules: ['product:pages'] })}\n`,
    )
    writeFileSync(path.join(packageDir, 'install.sh'), '#!/bin/bash\n')
  }

  it('pass: build runs in .release before stop; exchange updates src and keeps media', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-staged-ok-'))
    const target = path.join(root, 'install')
    const packageDir = path.join(root, 'package')
    try {
      writeLiveTree(target)
      writePackageTree(packageDir)
      const calls: string[] = []
      const releaseDir = releaseDirForTarget(target)
      const previousDir = previousDirForTarget(target)
      const failedDir = failedDirForTarget(target)
      mkdirSync(failedDir, { recursive: true })
      writeFileSync(path.join(failedDir, 'old-diagnosis.txt'), 'stale')

      const result = await runStagedCoreUpdate({
        targetDir: target,
        packageDir,
        includeModulesSync: true,
        runners: {
          npmCi: (cwd) => {
            calls.push(`npmCi:${cwd}`)
          },
          modulesSync: (cwd) => {
            calls.push(`modulesSync:${cwd}`)
          },
          migrate: (cwd) => {
            calls.push(`migrate:${cwd}`)
          },
          build: (cwd) => {
            calls.push(`build:${cwd}`)
            mkdirSync(path.join(cwd, 'node_modules'), { recursive: true })
            mkdirSync(path.join(cwd, '.next'), { recursive: true })
            writeFileSync(path.join(cwd, 'node_modules', 'built'), '1')
            writeFileSync(path.join(cwd, '.next', 'BUILD_ID'), 'new')
          },
          stopService: () => {
            calls.push('stop')
          },
          startService: () => {
            calls.push('start')
          },
        },
      })

      assert.equal(result.ok, true)
      const buildIdx = calls.findIndex((c) => c.startsWith('build:'))
      const stopIdx = calls.indexOf('stop')
      assert.ok(buildIdx >= 0)
      assert.ok(stopIdx > buildIdx)
      const migrateIdx = calls.findIndex((c) => c.startsWith('migrate:'))
      assert.ok(migrateIdx > stopIdx)
      assert.equal(calls[buildIdx], `build:${releaseDir}`)
      assert.equal(calls[migrateIdx], `migrate:${releaseDir}`)
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /new/)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), allowlistBody)
      assert.equal(readFileSync(path.join(target, '.starforge', 'note'), 'utf8'), 'keep-state')
      assert.match(readFileSync(path.join(previousDir, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(existsSync(releaseDir), false)
      assert.equal(existsSync(failedDir), false)
      assert.ok(calls.includes('start'))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: build throw leaves live alone, does not stop, and removes .release', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-staged-build-'))
    const target = path.join(root, 'install')
    const packageDir = path.join(root, 'package')
    try {
      writeLiveTree(target)
      writePackageTree(packageDir)
      const calls: string[] = []
      const releaseDir = releaseDirForTarget(target)
      const failedDir = failedDirForTarget(target)
      mkdirSync(failedDir, { recursive: true })
      writeFileSync(path.join(failedDir, 'old-diagnosis.txt'), 'stale')

      const result = await runStagedCoreUpdate({
        targetDir: target,
        packageDir,
        includeModulesSync: true,
        runners: {
          npmCi: () => {
            calls.push('npmCi')
          },
          modulesSync: () => {
            calls.push('modulesSync')
          },
          migrate: () => {
            calls.push('migrate')
          },
          build: () => {
            calls.push('build')
            throw new Error('build failed')
          },
          stopService: () => {
            calls.push('stop')
          },
          startService: () => {
            calls.push('start')
          },
        },
      })

      assert.equal(result.ok, false)
      assert.match(result.detail, /build failed/)
      assert.ok(calls.includes('build'))
      assert.equal(calls.includes('stop'), false)
      assert.equal(calls.includes('start'), false)
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(existsSync(releaseDir), false)
      assert.equal(readFileSync(path.join(failedDir, 'old-diagnosis.txt'), 'utf8'), 'stale')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: exchange throw after stop restores live src and calls start', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-staged-ex-'))
    const target = path.join(root, 'install')
    const packageDir = path.join(root, 'package')
    try {
      writeLiveTree(target)
      writePackageTree(packageDir)
      const calls: string[] = []
      const logs: string[] = []
      const failedDir = failedDirForTarget(target)
      mkdirSync(failedDir, { recursive: true })
      writeFileSync(path.join(failedDir, 'old-diagnosis.txt'), 'stale')

      const result = await runStagedCoreUpdate({
        targetDir: target,
        packageDir,
        includeModulesSync: true,
        runners: {
          npmCi: () => {},
          modulesSync: () => {},
          migrate: () => {},
          build: () => {},
          stopService: () => {
            calls.push('stop')
          },
          startService: () => {
            calls.push('start')
          },
          exchange: () => {
            calls.push('exchange')
            throw new Error('exchange failed')
          },
          log: (message) => {
            logs.push(message)
          },
        },
      })

      assert.equal(result.ok, false)
      assert.match(result.detail, /exchange failed/)
      assert.ok(calls.includes('stop'))
      assert.ok(calls.includes('exchange'))
      assert.ok(calls.includes('start'))
      assert.ok(calls.indexOf('start') > calls.indexOf('stop'))
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(readFileSync(path.join(failedDir, 'old-diagnosis.txt'), 'utf8'), 'stale')
      assert.ok(logs.some((line) => /put .* back|previous tree/i.test(line)))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: start throw after exchange restores previous names and keeps the failed tree', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-staged-rollback-'))
    const target = path.join(root, 'install')
    const packageDir = path.join(root, 'package')
    try {
      writeLiveTree(target)
      writePackageTree(packageDir)
      mkdirSync(path.join(target, 'node_modules'), { recursive: true })
      mkdirSync(path.join(target, '.next'), { recursive: true })
      writeFileSync(path.join(target, 'node_modules', 'built'), 'old')
      writeFileSync(path.join(target, '.next', 'BUILD_ID'), 'old')
      const releaseDir = releaseDirForTarget(target)
      const previousDir = previousDirForTarget(target)
      const failedDir = failedDirForTarget(target)
      mkdirSync(failedDir, { recursive: true })
      writeFileSync(path.join(failedDir, 'old-diagnosis.txt'), 'stale')
      const logs: string[] = []
      let starts = 0

      const result = await runStagedCoreUpdate({
        targetDir: target,
        packageDir,
        includeModulesSync: true,
        runners: {
          npmCi: () => {},
          modulesSync: () => {},
          migrate: () => {},
          build: (cwd) => {
            mkdirSync(path.join(cwd, 'node_modules'), { recursive: true })
            mkdirSync(path.join(cwd, '.next'), { recursive: true })
            writeFileSync(path.join(cwd, 'node_modules', 'built'), 'new')
            writeFileSync(path.join(cwd, '.next', 'BUILD_ID'), 'new')
          },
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

      assert.equal(result.ok, false)
      assert.match(result.detail, /start failed/)
      assert.equal(starts, 2)
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.match(readFileSync(path.join(failedDir, 'src', 'app.ts'), 'utf8'), /new/)
      assert.equal(existsSync(path.join(previousDir, 'src')), false)
      assert.equal(readFileSync(path.join(target, 'node_modules', 'built'), 'utf8'), 'old')
      assert.equal(readFileSync(path.join(failedDir, 'node_modules', 'built'), 'utf8'), 'new')
      assert.equal(readFileSync(path.join(target, '.next', 'BUILD_ID'), 'utf8'), 'old')
      assert.equal(readFileSync(path.join(failedDir, '.next', 'BUILD_ID'), 'utf8'), 'new')
      assert.match(readFileSync(path.join(target, 'package.json'), 'utf8'), /0\.1\.0/)
      assert.match(readFileSync(path.join(failedDir, 'package.json'), 'utf8'), /0\.2\.0/)
      assert.equal(existsSync(path.join(failedDir, 'old-diagnosis.txt')), false)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), allowlistBody)
      assert.equal(existsSync(path.join(failedDir, 'starforge.modules.json')), false)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(existsSync(path.join(failedDir, 'media')), false)
      assert.equal(readFileSync(path.join(target, '.starforge', 'note'), 'utf8'), 'keep-state')
      assert.equal(existsSync(releaseDir), false)
      assert.ok(logs.some((line) => /put .* back|previous tree/i.test(line)))
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('pass: core exchange leaves the allowlist and the next apply replaces .failed', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-exchange-core-'))
    const target = path.join(root, 'install')
    const releaseDir = releaseDirForTarget(target)
    const previousDir = previousDirForTarget(target)
    const failedDir = failedDirForTarget(target)
    try {
      mkdirSync(path.join(target, 'src'), { recursive: true })
      mkdirSync(path.join(releaseDir, 'src'), { recursive: true })
      mkdirSync(failedDir, { recursive: true })
      writeFileSync(path.join(target, 'src', 'app.ts'), 'export const live = "old"\n')
      writeFileSync(path.join(releaseDir, 'src', 'app.ts'), 'export const live = "new"\n')
      writeFileSync(path.join(target, 'next.config.ts'), 'export default { live: "old" }\n')
      writeFileSync(path.join(releaseDir, 'next.config.ts'), 'export default { live: "new" }\n')
      writeFileSync(path.join(target, 'starforge.modules.json'), '{"modules":["live"]}\n')
      writeFileSync(path.join(releaseDir, 'starforge.modules.json'), '{"modules":["release"]}\n')
      writeFileSync(path.join(failedDir, 'old-diagnosis.txt'), 'stale')

      exchangeReleaseIntoLive({
        targetDir: target,
        releaseDir,
        previousDir,
      })

      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), '{"modules":["live"]}\n')
      assert.match(readFileSync(path.join(target, 'next.config.ts'), 'utf8'), /new/)
      assert.match(readFileSync(path.join(previousDir, 'next.config.ts'), 'utf8'), /old/)
      assert.equal(
        readFileSync(path.join(releaseDir, 'starforge.modules.json'), 'utf8'),
        '{"modules":["release"]}\n',
      )
      assert.equal(existsSync(path.join(previousDir, 'starforge.modules.json')), false)
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /new/)
      assert.match(readFileSync(path.join(previousDir, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(existsSync(failedDir), false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('pass: includeAllowlist moves starforge.modules.json and restore keeps that failed file', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-exchange-allow-'))
    const target = path.join(root, 'install')
    const releaseDir = releaseDirForTarget(target)
    const previousDir = previousDirForTarget(target)
    const failedDir = failedDirForTarget(target)
    try {
      mkdirSync(path.join(target, 'src'), { recursive: true })
      mkdirSync(path.join(releaseDir, 'src'), { recursive: true })
      mkdirSync(failedDir, { recursive: true })
      writeFileSync(path.join(target, 'src', 'app.ts'), 'export const live = "old"\n')
      writeFileSync(path.join(releaseDir, 'src', 'app.ts'), 'export const live = "new"\n')
      writeFileSync(path.join(target, 'starforge.modules.json'), '{"modules":["live"]}\n')
      writeFileSync(path.join(releaseDir, 'starforge.modules.json'), '{"modules":["release"]}\n')
      writeFileSync(path.join(failedDir, 'old-diagnosis.txt'), 'stale')

      exchangeReleaseIntoLive({
        targetDir: target,
        releaseDir,
        previousDir,
        includeAllowlist: true,
      })

      assert.equal(existsSync(failedDir), false)
      assert.equal(
        readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'),
        '{"modules":["release"]}\n',
      )
      assert.equal(
        readFileSync(path.join(previousDir, 'starforge.modules.json'), 'utf8'),
        '{"modules":["live"]}\n',
      )
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /new/)
      assert.equal(existsSync(path.join(releaseDir, 'starforge.modules.json')), false)

      restoreLiveFromPrevious({
        targetDir: target,
        previousDir,
        includeAllowlist: true,
      })

      assert.equal(
        readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'),
        '{"modules":["live"]}\n',
      )
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(
        readFileSync(path.join(failedDir, 'starforge.modules.json'), 'utf8'),
        '{"modules":["release"]}\n',
      )
      assert.match(readFileSync(path.join(failedDir, 'src', 'app.ts'), 'utf8'), /new/)
      assert.equal(existsSync(path.join(previousDir, 'starforge.modules.json')), false)
      assert.equal(existsSync(path.join(previousDir, 'src')), false)
      assert.equal(existsSync(failedDir), true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: restore leaves the live path in place when the aside rename cannot land', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-restore-blocked-'))
    const target = path.join(root, 'install')
    const previousDir = previousDirForTarget(target)
    const failedDir = failedDirForTarget(target)
    try {
      mkdirSync(path.join(target, 'src'), { recursive: true })
      mkdirSync(path.join(previousDir, 'src'), { recursive: true })
      mkdirSync(path.join(failedDir, 'src'), { recursive: true })
      writeFileSync(path.join(target, 'src', 'app.ts'), 'export const live = "new"\n')
      writeFileSync(path.join(previousDir, 'src', 'app.ts'), 'export const live = "old"\n')
      writeFileSync(path.join(failedDir, 'src', 'keep.txt'), 'blocker')

      assert.throws(() =>
        restoreLiveFromPrevious({
          targetDir: target,
          previousDir,
        }),
      )
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /new/)
      assert.match(readFileSync(path.join(previousDir, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(readFileSync(path.join(failedDir, 'src', 'keep.txt'), 'utf8'), 'blocker')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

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

  it('fail: a signal kill is a build failure and is not tried on the next launcher', () => {
    const killed = decideServiceSpawn({ status: null, signal: 'SIGKILL' })
    assert.equal(killed.kind, 'fail')
    if (killed.kind !== 'fail') return
    assert.match(killed.detail, /SIGKILL/)

    const exited = decideServiceSpawn({ status: 1, signal: null })
    assert.equal(exited.kind, 'fail')
    if (exited.kind !== 'fail') return
    assert.equal(exited.detail, 'exit 1')

    assert.equal(decideServiceSpawn({ status: null, signal: null }).kind, 'retry')
    assert.equal(decideServiceSpawn({ status: 0, signal: null }).kind, 'ok')
  })

  it('fail: a killed build deletes .release, does not stop, and leaves the live allowlist', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-staged-kill-'))
    const target = path.join(root, 'install')
    const packageDir = path.join(root, 'package')
    try {
      writeLiveTree(target)
      writePackageTree(packageDir)
      const calls: string[] = []
      const failedDir = failedDirForTarget(target)
      mkdirSync(failedDir, { recursive: true })
      writeFileSync(path.join(failedDir, 'old-diagnosis.txt'), 'stale')
      const result = await runStagedCoreUpdate({
        targetDir: target,
        packageDir,
        includeModulesSync: false,
        progress: { rootDir: target, action: 'core-update', target: 'core' },
        runners: {
          npmCi: (cwd) => {
            assert.equal(cwd.endsWith('.release'), true)
          },
          build: (cwd) => {
            calls.push('build')
            assert.equal(cwd, releaseDirForTarget(target))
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
      assert.equal(result.ok, false)
      assert.match(result.detail, /killed/)
      assert.deepEqual(calls, ['build'])
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(existsSync(path.join(target, 'src', 'partial.txt')), false)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), allowlistBody)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(existsSync(releaseDirForTarget(target)), false)
      assert.equal(readFileSync(path.join(failedDir, 'old-diagnosis.txt'), 'utf8'), 'stale')
      assert.equal(progressState(target), 'failed')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: migrate after stop starts the old service and does not write .failed', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-staged-migrate-'))
    const target = path.join(root, 'install')
    const packageDir = path.join(root, 'package')
    try {
      writeLiveTree(target)
      writePackageTree(packageDir)
      const calls: string[] = []
      const result = await runStagedCoreUpdate({
        targetDir: target,
        packageDir,
        includeModulesSync: false,
        progress: { rootDir: target, action: 'core-update', target: 'core' },
        runners: {
          npmCi: () => {},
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
      assert.equal(result.ok, false)
      assert.match(result.detail, /migrate failed/)
      assert.deepEqual(calls, ['stop', 'migrate', 'start'])
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(existsSync(path.join(target, 'src', 'partial.txt')), false)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), allowlistBody)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(existsSync(releaseDirForTarget(target)), false)
      assert.equal(existsSync(previousDirForTarget(target)), false)
      assert.equal(existsSync(failedDirForTarget(target)), false)
      assert.equal(progressState(target), 'failed')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: health timeout after start puts the previous tree back and keeps .failed', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-staged-health-'))
    const target = path.join(root, 'install')
    const packageDir = path.join(root, 'package')
    try {
      writeLiveTree(target)
      writePackageTree(packageDir)
      let starts = 0
      let restarts = 0
      const result = await runStagedCoreUpdate({
        targetDir: target,
        packageDir,
        includeModulesSync: false,
        requireInstallIdentity: true,
        progress: { rootDir: target, action: 'core-update', target: 'core' },
        confirmIdentity: async () => ({
          ok: false,
          detail: `${INSTALL_IDENTITY_TIMEOUT} (build id mismatch)`,
        }),
        runners: {
          npmCi: () => {},
          build: (cwd) => {
            writeIdentity(cwd, 'build-new', ['product:pages'])
            writeFileSync(path.join(cwd, 'src', 'marker.txt'), 'release')
          },
          migrate: () => {},
          stopService: () => {},
          startService: () => {
            starts += 1
          },
          restartService: () => {
            restarts += 1
          },
        },
      })
      const failedDir = failedDirForTarget(target)
      assert.equal(result.ok, false)
      assert.match(result.detail, new RegExp(INSTALL_IDENTITY_TIMEOUT))
      assert.equal(starts, 1)
      assert.equal(restarts, 1)
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /old/)
      assert.equal(existsSync(path.join(target, 'src', 'marker.txt')), false)
      assert.equal(readFileSync(path.join(failedDir, 'src', 'marker.txt'), 'utf8'), 'release')
      assert.match(readFileSync(path.join(failedDir, 'src', 'app.ts'), 'utf8'), /new/)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), allowlistBody)
      assert.equal(existsSync(path.join(failedDir, 'starforge.modules.json')), false)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(existsSync(path.join(failedDir, 'media')), false)
      assert.equal(existsSync(path.join(previousDirForTarget(target), 'src')), false)
      assert.equal(existsSync(releaseDirForTarget(target)), false)
      assert.equal(progressState(target), 'failed')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('pass: a core update after a pack apply leaves the pack allowlist in place', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-pack-then-core-'))
    const target = path.join(root, 'install')
    const packageDir = path.join(root, 'package')
    try {
      writeLiveTree(target)
      writePackageTree(packageDir)
      const packAllowlist = {
        flavor: 'custom',
        modules: ['product:pages', 'notice-bar'],
        registryPackages: {},
      }
      const packBody = `${JSON.stringify(packAllowlist, null, 2)}\n`
      const packageAllowlist = readFileSync(
        path.join(packageDir, 'starforge.modules.json'),
        'utf8',
      )
      assert.notEqual(packageAllowlist, packBody)
      const packed = await runStagedPackApply({
        targetDir: target,
        steps: planModulesApplySteps(),
        nextAllowlist: packAllowlist,
        runners: {
          modulesSync: () => {},
          build: () => {},
          migrate: () => {},
          stopService: () => {},
          startService: () => {},
        },
      })
      assert.equal(packed.ok, true)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), packBody)
      const releaseDir = releaseDirForTarget(target)
      const updated = await runStagedCoreUpdate({
        targetDir: target,
        packageDir,
        includeModulesSync: false,
        runners: {
          npmCi: (cwd) => {
            assert.equal(cwd, releaseDir)
          },
          build: (cwd) => {
            assert.equal(cwd, releaseDir)
            assert.equal(cwd.endsWith('.release'), true)
            assert.equal(readFileSync(path.join(cwd, 'starforge.modules.json'), 'utf8'), packBody)
            assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), packBody)
          },
          migrate: () => {},
          stopService: () => {},
          startService: () => {},
        },
      })
      assert.equal(updated.ok, true)
      assert.equal(readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'), packBody)
      assert.notEqual(
        readFileSync(path.join(target, 'starforge.modules.json'), 'utf8'),
        packageAllowlist,
      )
      assert.match(readFileSync(path.join(target, 'src', 'app.ts'), 'utf8'), /new/)
      assert.equal(readFileSync(path.join(target, 'media', 'photo.jpg'), 'utf8'), 'keep-upload')
      assert.equal(existsSync(releaseDir), false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('install-update exclusive lock', () => {
  it('fail: a held lock refuses a second update before npm', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-update-lock-'))
    try {
      mkdirSync(path.join(root, '.starforge'), { recursive: true })
      const acquire = (lockPath: string) =>
        acquireUpdateLockExclusiveCreate(lockPath)
      const held = acquire(updateLockPath(root))
      assert.equal(held.ok, true)
      if (!held.ok) return

      let npmStep = false
      try {
        const second = await withInstallUpdateLock({
          installDir: root,
          acquire,
          run: () => {
            npmStep = true
            return 0
          },
        })
        assert.equal(second.ok, false)
        if (second.ok) return
        assert.match(second.detail, /another update is running/i)
        assert.equal(npmStep, false)
      } finally {
        held.lock.release()
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: exclusive create refuses a second acquire without systemd', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-update-excl-'))
    try {
      mkdirSync(path.join(root, '.starforge'), { recursive: true })
      const lockPath = updateLockPath(root)
      const first = acquireUpdateLockExclusiveCreate(lockPath)
      assert.equal(first.ok, true)
      if (!first.ok) return
      try {
        const second = acquireUpdateLockExclusiveCreate(lockPath)
        assert.equal(second.ok, false)
        if (second.ok) return
        assert.match(second.detail, /another update is running/i)
      } finally {
        first.lock.release()
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('pass: flock acquires and releases on Linux; skipped on Windows', async () => {
    if (process.platform === 'win32') {
      return
    }
    const root = mkdtempSync(path.join(tmpdir(), 'sf-update-flock-'))
    try {
      mkdirSync(path.join(root, '.starforge'), { recursive: true })
      const lockPath = updateLockPath(root)
      const first = await acquireUpdateLockFlock(lockPath)
      assert.equal(first.ok, true)
      if (!first.ok) return
      try {
        const second = await acquireUpdateLockFlock(lockPath)
        assert.equal(second.ok, false)
        if (second.ok) return
        assert.match(second.detail, /another update is running/i)
      } finally {
        first.lock.release()
      }
      const third = await acquireUpdateLockFlock(lockPath)
      assert.equal(third.ok, true)
      if (third.ok) third.lock.release()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
