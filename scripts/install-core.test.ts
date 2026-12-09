/**
 * Installer core step unit tests (I2).
 * Injected plans/values — no live GitHub Packages, npm ci, or /etc writes.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import path from 'node:path'

import { CORE_PACKAGE_NAME } from './lib/pack-core-package.mts'
import {
  FORBIDDEN_STARFORGE_ENV_KEYS,
  MIN_SIGNING_SECRET_LENGTH,
  STARFORGE_ENV_KEYS,
  STARFORGE_SERVICE_USER,
  UNSET_INSTALL_ENV_KEYS,
  assertArgvHasNoSecrets,
  assertEnvKeysAllowed,
  assertNoForbiddenEnvEntries,
  assertNpmCiUser,
  ROOT_OWNER,
  SERVICE_OWNER,
  rootOwnedFiles,
  rootOwnedTrees,
  rootTreeChownArgs,
  serviceTreeChownArgs,
  serviceUserDirs,
  serviceUserExecPlans,
  serviceUserMkdirArgs,
  serviceUserRuntimeEnv,
  serviceUserTreePlans,
  ensureInstallerUmask,
  ownerSignupArgv,
  assertSecretsValid,
  buildStarforgeEnvValues,
  buildUnpackSteps,
  formatEnvFile,
  generateInstallSecret,
  normalizeSiteUrl,
  parseEnvFile,
  parseInstallCoreArgs,
  planCoreUnpack,
  planEnvWrite,
  readSecretsFromEnvValues,
  unpackStepsUseGitClone,
  type InstallSecrets,
  type StarforgeEnvValues,
} from './lib/install-core.mts'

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

describe('install-core unpack without git clone', () => {
  it('pass: plan downloads @seraxes/core via npm-pack-extract, not git clone', () => {
    const plan = planCoreUnpack()
    assert.equal(plan.method, 'npm-pack-extract')
    assert.equal(plan.packageName, CORE_PACKAGE_NAME)
    assert.equal(plan.gitClone, false)
    assert.equal(plan.separateConsentDownload, false)
  })

  it('pass: unpack steps extract the npm pack layout and never git clone', () => {
    const steps = buildUnpackSteps({
      tarballPath: '/tmp/starforge-core-0.1.0.tgz',
      targetDir: '/var/www/starforge',
      extractDir: '/tmp/extract',
    })
    assert.equal(unpackStepsUseGitClone(steps), false)
    assert.ok(steps.some((s) => s.kind === 'tar-extract'))
    assert.ok(steps.some((s) => s.kind === 'copy-tree'))
    assert.ok(
      steps.some(
        (s) =>
          s.kind === 'copy-tree' &&
          s.args[0] === path.join('/tmp/extract', 'package'),
      ),
    )
    assert.ok(!steps.some((s) => s.kind === 'git-clone'))
  })

  it('fail detector: flags an injected git-clone step', () => {
    assert.equal(
      unpackStepsUseGitClone([
        { kind: 'git-clone', args: ['https://github.com/seraxes/starforge.git'] },
      ]),
      true,
    )
    assert.equal(
      unpackStepsUseGitClone([
        { kind: 'exec', args: ['git', 'clone', 'https://example.com/repo.git'] },
      ]),
      true,
    )
  })
})

describe('install-core npm ci refuses root', () => {
  it('pass: starforge user is allowed', () => {
    const gate = assertNpmCiUser(STARFORGE_SERVICE_USER)
    assert.equal(gate.ok, true)
    assert.equal(gate.user, 'starforge')
  })

  it('fail: root is refused', () => {
    const root = assertNpmCiUser('root')
    assert.equal(root.ok, false)
    assert.match(root.detail, /not root/)

    const zero = assertNpmCiUser('0')
    assert.equal(zero.ok, false)
  })

  it('fail: any other user is refused', () => {
    const gate = assertNpmCiUser('ubuntu')
    assert.equal(gate.ok, false)
    assert.match(gate.detail, /starforge/)
  })

  it('fail: www-data is not the app user', () => {
    const gate = assertNpmCiUser('www-data')
    assert.equal(gate.ok, false)
    assert.match(gate.detail, /starforge/)
  })

  it('pass: installer umask keeps the directory search bit', () => {
    if (process.platform === 'win32') return
    ensureInstallerUmask()
    const previous = ensureInstallerUmask()
    assert.equal(previous, 0o022)
  })
})

describe('install-core npm runs as starforge in the install directory', () => {
  it('pass: ownership plan keeps root on install.sh/scripts and starforge on writable dirs', () => {
    const root = '/var/www/starforge'
    assert.deepEqual(rootTreeChownArgs(path.join(root, 'install.sh'), false), [
      ROOT_OWNER,
      path.join(root, 'install.sh'),
    ])
    assert.deepEqual(rootTreeChownArgs(path.join(root, 'scripts'), true), [
      '-R',
      ROOT_OWNER,
      path.join(root, 'scripts'),
    ])
    assert.deepEqual(serviceTreeChownArgs(path.join(root, 'media')), [
      '-R',
      SERVICE_OWNER,
      path.join(root, 'media'),
    ])
    assert.deepEqual(serviceUserMkdirArgs(path.join(root, 'node_modules')), [
      '-d',
      '-o',
      'starforge',
      '-g',
      'starforge',
      '-m',
      '755',
      path.join(root, 'node_modules'),
    ])
    assert.deepEqual(
      rootOwnedFiles(root),
      [path.join(root, 'install.sh')],
    )
    assert.deepEqual(
      rootOwnedTrees(root),
      ['scripts', 'src', 'packages', 'public'].map((name) => path.join(root, name)),
    )
    assert.deepEqual(
      serviceUserDirs(root),
      ['media', 'node_modules', '.next', '.starforge', '.npm', 'src/generated'].map((name) =>
        path.join(root, name),
      ),
    )

    const plans = serviceUserTreePlans(root)
    assert.ok(
      !plans.some(
        (plan) =>
          plan.command === 'chown' &&
          plan.args.includes(SERVICE_OWNER) &&
          plan.args.at(-1) === root,
      ),
      'must not recursively chown the install root to starforge',
    )
    assert.ok(
      plans.some(
        (plan) =>
          plan.command === 'chown' &&
          plan.args.includes(ROOT_OWNER) &&
          plan.args.at(-1) === path.join(root, 'install.sh'),
      ),
    )
    assert.ok(
      plans.some(
        (plan) =>
          plan.command === 'chown' &&
          plan.args.includes('-R') &&
          plan.args.includes(ROOT_OWNER) &&
          plan.args.at(-1) === path.join(root, 'scripts'),
      ),
    )
    for (const name of ['src', 'packages', 'public'] as const) {
      assert.ok(
        plans.some(
          (plan) =>
            plan.command === 'chown' &&
            plan.args.includes(ROOT_OWNER) &&
            plan.args.at(-1) === path.join(root, name),
        ),
        name,
      )
    }
    for (const name of [
      'media',
      'node_modules',
      '.next',
      '.starforge',
      '.npm',
      'src/generated',
    ] as const) {
      assert.ok(
        plans.some(
          (plan) =>
            plan.command === 'chown' &&
            plan.args.includes(SERVICE_OWNER) &&
            plan.args.at(-1) === path.join(root, name),
        ),
        name,
      )
      assert.ok(
        plans.some(
          (plan) =>
            plan.command === 'install' &&
            plan.args.at(-1) === path.join(root, name),
        ),
        `mkdir ${name}`,
      )
    }

    const exec = serviceUserExecPlans('npm', ['ci'])
    assert.equal(exec[0]?.command, 'runuser')
    assert.deepEqual(exec[0]?.args.slice(0, 4), ['-u', 'starforge', '--', 'npm'])
    assert.equal(exec[1]?.command, 'sudo')
    assert.equal(exec.some((plan) => plan.args.includes('uid')), false)
    const env = serviceUserRuntimeEnv({ HOME: '/root', NODE_AUTH_TOKEN: 'x' }, root)
    assert.equal(env.HOME, root)
    assert.equal(env.NODE_AUTH_TOKEN, 'x')
    assert.match(String(env.npm_config_cache), /starforge[/\\]\.npm$/)
  })

  it('pass: owner signup runs tsx directly and does not preload CommonJS', () => {
    const signup = ownerSignupArgv()
    assert.equal(signup.command, process.execPath)
    assert.deepEqual(signup.args, [
      'node_modules/tsx/dist/cli.mjs',
      'scripts/install-create-owner.mts',
    ])
  })

  it('fail: owner signup does not pass a require preload', () => {
    const signup = ownerSignupArgv()
    assert.equal(signup.args.includes('--require'), false)
    assert.equal(signup.args.includes('npx'), false)
  })

  it('fail: an empty home does not invent a cache path', () => {
    const env = serviceUserRuntimeEnv({ HOME: '/root' }, '   ')
    assert.equal(env.HOME, '/root')
    assert.equal(env.npm_config_cache, undefined)
  })
})

describe('install-core env written once', () => {
  it('pass: first run plans a mode-640 write with only allowed keys', () => {
    const values = validEnvValues()
    const planned = planEnvWrite({
      envFileExists: false,
      nextValues: values,
    })
    assert.equal(planned.ok, true)
    assert.equal(planned.plan?.action, 'write')
    if (planned.plan?.action !== 'write') throw new Error('expected write')
    assert.equal(planned.plan.mode, 0o640)

    const body = formatEnvFile(planned.plan.values)
    const parsed = parseEnvFile(body)
    assert.deepEqual(Object.keys(parsed).sort(), [...STARFORGE_ENV_KEYS].sort())
    assert.equal(parsed.BETTER_AUTH_URL, 'https://example.com')
    assert.equal(parsed.NEXT_PUBLIC_APP_URL, 'https://example.com')
    assert.equal(parsed.STARFORGE_ADMIN_EMAILS, 'owner@example.com')
    assert.equal(parsed.STARFORGE_DEVELOPER_ADMIN_EMAILS, 'owner@example.com')
    assert.equal(parsed.STARFORGE_TRUSTED_PROXY_HOPS, '1')
    for (const key of UNSET_INSTALL_ENV_KEYS) {
      assert.equal(parsed[key], undefined, key)
    }
    for (const key of FORBIDDEN_STARFORGE_ENV_KEYS) {
      assert.equal(parsed[key], undefined, key)
    }
  })

  it('pass: buildStarforgeEnvValues wires site URL and owner email', () => {
    const built = buildStarforgeEnvValues({
      databaseUrl: 'postgresql://u:p@127.0.0.1:5432/db',
      redisUrl: 'redis://127.0.0.1:6379',
      siteUrl: 'https://play.example.org/',
      ownerEmail: 'boss@example.org',
      secrets: validSecrets(),
    })
    assert.equal(built.ok, true)
    assert.equal(built.values?.BETTER_AUTH_URL, 'https://play.example.org')
    assert.equal(built.values?.NEXT_PUBLIC_APP_URL, 'https://play.example.org')
    assert.equal(built.values?.STARFORGE_ADMIN_EMAILS, 'boss@example.org')
    assert.equal(
      built.values?.STARFORGE_DEVELOPER_ADMIN_EMAILS,
      'boss@example.org',
    )
  })
})

describe('install-core second run leaves secrets unchanged', () => {
  it('pass: existing env file is skipped and prior secrets are returned', () => {
    const first = validEnvValues({
      PAYLOAD_SECRET: 'first-payload-secret-value-32chars!!',
      BETTER_AUTH_SECRET: 'first-better-auth-secret-32chars!!!',
      SF_PAY_CREDENTIALS_KEY: 'first-pay-credentials-key-32chars!!!!',
    })
    const existingBody = formatEnvFile(first)
    const secondSecrets = validSecrets()
    const next = validEnvValues({
      PAYLOAD_SECRET: secondSecrets.payloadSecret,
      BETTER_AUTH_SECRET: secondSecrets.betterAuthSecret,
      SF_PAY_CREDENTIALS_KEY: secondSecrets.payCredentialsKey,
    })

    const planned = planEnvWrite({
      envFileExists: true,
      existingContents: existingBody,
      nextValues: next,
    })
    assert.equal(planned.ok, true)
    assert.equal(planned.plan?.action, 'skip')
    if (planned.plan?.action !== 'skip') throw new Error('expected skip')

    const kept = readSecretsFromEnvValues(planned.plan.existing)
    assert.equal(kept.payloadSecret, first.PAYLOAD_SECRET)
    assert.equal(kept.betterAuthSecret, first.BETTER_AUTH_SECRET)
    assert.equal(kept.payCredentialsKey, first.SF_PAY_CREDENTIALS_KEY)
    assert.notEqual(kept.payloadSecret, secondSecrets.payloadSecret)
  })
})

describe('install-core rejects token or password in starforge.env', () => {
  it('fail: NODE_AUTH_TOKEN key is refused', () => {
    const check = assertEnvKeysAllowed(['DATABASE_URL', 'NODE_AUTH_TOKEN'])
    assert.equal(check.ok, false)
    assert.match(check.detail, /NODE_AUTH_TOKEN/)

    const entries = assertNoForbiddenEnvEntries({
      DATABASE_URL: 'postgresql://x',
      NODE_AUTH_TOKEN: 'ghp_should_not_land_here',
    })
    assert.equal(entries.ok, false)
  })

  it('fail: owner password keys are refused', () => {
    for (const key of [
      'OWNER_PASSWORD',
      'STARFORGE_OWNER_PASSWORD',
      'PASSWORD',
    ] as const) {
      const check = assertEnvKeysAllowed([key])
      assert.equal(check.ok, false, key)
      assert.match(check.detail, /must not store/)
    }
  })

  it('fail: formatEnvFile throws when forbidden keys sneak into the map', () => {
    const poisoned = {
      ...validEnvValues(),
      NODE_AUTH_TOKEN: 'nope',
    } as StarforgeEnvValues & { NODE_AUTH_TOKEN: string }
    assert.throws(() => formatEnvFile(poisoned), /NODE_AUTH_TOKEN/)
  })

  it('fail: argv must not carry token or password flags', () => {
    assert.equal(assertArgvHasNoSecrets(['--site-url', 'https://x']).ok, true)
    assert.equal(assertArgvHasNoSecrets(['--token=abc']).ok, false)
    assert.equal(assertArgvHasNoSecrets(['--password', 'secret']).ok, false)
    assert.equal(assertArgvHasNoSecrets(['--node-auth-token=x']).ok, false)
    assert.equal(parseInstallCoreArgs(['--token', 'abc']).ok, false)
  })
})

describe('install-core secrets and site URL', () => {
  it('pass: generated secrets differ, meet length, and are not placeholders', () => {
    const secrets: InstallSecrets = {
      payloadSecret: generateInstallSecret(),
      betterAuthSecret: generateInstallSecret(),
      payCredentialsKey: generateInstallSecret(),
    }
    const check = assertSecretsValid(secrets)
    assert.equal(check.ok, true)
    assert.notEqual(secrets.payloadSecret, secrets.betterAuthSecret)
    assert.notEqual(secrets.payloadSecret, secrets.payCredentialsKey)
    assert.ok(secrets.payloadSecret.length >= MIN_SIGNING_SECRET_LENGTH)
    assert.ok(secrets.betterAuthSecret.length >= MIN_SIGNING_SECRET_LENGTH)
  })

  it('fail: placeholder and identical secrets are refused', () => {
    assert.equal(
      assertSecretsValid({
        payloadSecret: 'dev-only-change-me-to-a-long-random-string',
        betterAuthSecret: 'b'.repeat(40),
        payCredentialsKey: 'c'.repeat(40),
      }).ok,
      false,
    )
    const same = 'x'.repeat(40)
    assert.equal(
      assertSecretsValid({
        payloadSecret: same,
        betterAuthSecret: same,
        payCredentialsKey: 'y'.repeat(40),
      }).ok,
      false,
    )
  })

  it('fail: http site URL and credentialed URLs are refused', () => {
    assert.equal(normalizeSiteUrl('http://example.com').ok, false)
    assert.equal(
      normalizeSiteUrl('https://user:token@example.com').ok,
      false,
    )
    assert.equal(normalizeSiteUrl('https://example.com').ok, true)
  })
})
