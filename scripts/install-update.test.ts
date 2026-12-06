/**
 * Installer update step unit tests (I5).
 * Injected plans/values — no live GitHub Packages, systemd, or /etc writes.
 */
import assert from 'node:assert/strict'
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
  assertUpdateDoesNotRunSeed,
  assertUpdateHasNoGit,
  decideAfterDownloadFailure,
  decideAfterDownloadSuccess,
  downloadComesBeforeStop,
  mediaPathForTarget,
  parseInstallUpdateArgs,
  planUpdatePostDownload,
  planUpdatePreservation,
  planUpdateSteps,
  updateStepsUseGit,
} from './lib/install-update.mts'

function validSecrets(): InstallSecrets {
  return {
    payloadSecret: 'a'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-payload',
    betterAuthSecret: 'b'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-better',
    payCredentialsKey: 'c'.repeat(MIN_SIGNING_SECRET_LENGTH) + '-paycred',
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
    assert.notEqual(
      preserved.plan?.keptSecrets.payloadSecret,
      wouldBeNext.PAYLOAD_SECRET,
    )

    const success = decideAfterDownloadSuccess()
    assert.equal(success.downloadOk, true)
    assert.equal(success.stopService, true)
    assert.equal(success.continueUpdate, true)

    const post = planUpdatePostDownload()
    assert.deepEqual(post.orderedPhases, [
      'stop-service',
      'unpack-core',
      'npm-ci',
      'modules-sync',
      'db-migrate',
      'build',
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

describe('install-update argv', () => {
  it('pass: parses target/env/auth/package flags', () => {
    const parsed = parseInstallUpdateArgs([
      '--target-dir',
      '/var/www/starforge',
      '--env-file=/etc/starforge/starforge.env',
      '--npm-auth-file',
      '/etc/starforge/npm-token',
      '--core-package',
      '@starforge/core',
    ])
    assert.equal(parsed.ok, true)
    assert.equal(parsed.targetDir, '/var/www/starforge')
    assert.equal(parsed.envFilePath, '/etc/starforge/starforge.env')
    assert.equal(parsed.npmAuthFilePath, '/etc/starforge/npm-token')
    assert.equal(parsed.corePackage, '@starforge/core')
  })

  it('fail: token/password argv flags are refused', () => {
    const bad = parseInstallUpdateArgs(['--token', 'secret'])
    assert.equal(bad.ok, false)
  })
})
