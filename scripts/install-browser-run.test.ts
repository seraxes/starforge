/**
 * Browser installer run tests (B4).
 * Planner orchestration with stub hosts — no Postgres, systemd, or live port.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import { CORE_PACKAGE_NAME, ENV_FILE_MODE, parseEnvFile } from './lib/install-core.mts'
import { INSTALL_FORM_FIELD_ID } from './lib/install-form.mts'
import {
  INSTALL_BROWSER_PROGRESS_PATH,
  INSTALL_GATE_COOKIE,
  INSTALL_GATE_PASSWORD_FIELD,
  createInstallBrowserGate,
  handleInstallBrowserRequest,
} from './lib/install-browser.mts'
import {
  INSTALL_BROWSER_PROGRESS_LABEL,
  runCapture,
  runInstallBrowser,
  treeIsAlreadyCorePackage,
  type InstallBrowserProgressEvent,
  type InstallBrowserRunHost,
  type InstallBrowserRunInput,
  type InstallBrowserRunResult,
  type InstallBrowserRunner,
} from './lib/install-browser-run.mts'
import type { PreflightProbes } from './lib/install-preflight.mts'

const GATE_PASSWORD = 'test-gate-password-once'

const FORGE_NGINX_CONFIG = `
server {
  listen 80;
  server_name forge.example.com;
  return 301 https://$host$request_uri;
}
server {
  listen 443 ssl;
  server_name other.example.com;
  ssl_certificate /etc/letsencrypt/live/other.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/other.example.com/privkey.pem;
}
server {
  listen 443 ssl;
  server_name forge.example.com;
  ssl_certificate /etc/letsencrypt/live/forge.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/forge.example.com/privkey.pem;
}
`

const OTHER_HOST_NGINX_CONFIG = `
server {
  listen 443 ssl;
  server_name other.example.com;
  ssl_certificate /etc/letsencrypt/live/other.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/other.example.com/privkey.pem;
}
`

function cookieFromSetCookie(setCookie: string | undefined): string {
  assert.ok(setCookie, 'expected Set-Cookie')
  return setCookie.split(';')[0] ?? ''
}

function encodeForm(values: Record<string, string>): string {
  return Object.entries(values)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&')
}

function validAnswers(opts: { includeToken: boolean }): Record<string, string> {
  const values: Record<string, string> = {
    [INSTALL_FORM_FIELD_ID.siteUrl]: 'https://forge.example.com',
    [INSTALL_FORM_FIELD_ID.databaseUrl]:
      'postgresql://starforge:secret@db.internal:5432/starforge',
    [INSTALL_FORM_FIELD_ID.redisUrl]: 'redis://127.0.0.1:6379',
    [INSTALL_FORM_FIELD_ID.ownerEmail]: 'owner@example.com',
    [INSTALL_FORM_FIELD_ID.ownerName]: 'Site Owner',
    [INSTALL_FORM_FIELD_ID.ownerPassword]: '',
    [INSTALL_FORM_FIELD_ID.confirmPassword]: '',
    'module:product:audit': 'true',
  }
  if (opts.includeToken) {
    values[INSTALL_FORM_FIELD_ID.githubToken] = 'ghp_test_token_not_real'
  }
  return values
}

function passingProbes(): PreflightProbes {
  return {
    node: { version: 'v22.23.4' },
    postgres: {
      version: '16.0',
      acceptsConnection: true,
      listenAddresses: ['127.0.0.1'],
      host: 'db.internal',
    },
    redis: {
      version: '7.0.0',
      ping: 'PONG',
      bindAddresses: ['127.0.0.1'],
    },
    nginx: {
      version: '1.24.0',
      binaryRuns: true,
      serviceUp: true,
    },
    ram: { freeBytes: 9 * 1024 * 1024 * 1024 },
  }
}

type StubState = {
  envContents: string | null
  npmToken: string
  ownerEmail: string | null
  certExists: boolean
  keyExists: boolean
  localHealth: boolean
  publicHealth: boolean
  nginxConfig: string
  writtenNginx: string
  nginxWrites: number
  createOwnerCalls: number
  starterCalls: number
  starterSawSeedFlag: boolean
  unpackCalls: number
  writtenSecrets: { payload?: string; betterAuth?: string; pay?: string }
}

function createStubHost(state: StubState): InstallBrowserRunHost {
  return {
    gatherPreflightProbes: async () => passingProbes(),
    isCorePackageTree: () => true,
    unpackCorePackage: async () => {
      state.unpackCalls += 1
    },
    readNpmToken: () => state.npmToken,
    writeNpmToken: (_path, token) => {
      state.npmToken = token
    },
    runNpmCi: async () => {},
    envFileExists: () => state.envContents !== null,
    readEnvFile: () => state.envContents ?? '',
    writeEnvFile: ({ contents }) => {
      state.envContents = contents
      const parsed = parseEnvFile(contents)
      state.writtenSecrets = {
        payload: parsed.PAYLOAD_SECRET,
        betterAuth: parsed.BETTER_AUTH_SECRET,
        pay: parsed.SF_PAY_CREDENTIALS_KEY,
      }
    },
    writeAllowlist: () => {},
    runModulesSync: async () => {},
    runMigrate: async () => {},
    runStarter: async ({ env, command }) => {
      state.starterCalls += 1
      state.starterSawSeedFlag = Boolean(
        env.STARFORGE_SEEDING || env.STARFORGE_ALLOW_PRODUCTION_SEED,
      )
      if (command !== 'starter') {
        throw new Error(`unexpected starter command ${command}`)
      }
    },
    lookupOwnerEmail: async ({ email }) => {
      if (state.ownerEmail && state.ownerEmail.toLowerCase() === email.trim().toLowerCase()) {
        return state.ownerEmail
      }
      return null
    },
    createOwner: async ({ email }) => {
      state.createOwnerCalls += 1
      state.ownerEmail = email
    },
    runBuild: async () => {},
    resolveAbsoluteNodePath: () => '/usr/bin/node',
    writeAndStartSystemd: async () => {},
    pathExists: (filePath) => {
      if (filePath.includes('fullchain') || filePath.endsWith('.pem') && filePath.includes('cert')) {
        return state.certExists
      }
      if (filePath.includes('privkey') || filePath.includes('key')) {
        return state.keyExists
      }
      return state.certExists && state.keyExists
    },
    readNginxConfig: () => state.nginxConfig,
    writeNginxSite: async ({ configText }) => {
      state.nginxWrites += 1
      state.writtenNginx = configText
    },
    checkHealth: async (url) => {
      if (url.startsWith('http://127.0.0.1')) return state.localHealth
      return state.publicHealth
    },
  }
}

function baseRunInput(rootDir: string, values: Record<string, string>) {
  return {
    rootDir,
    values,
    selected: [],
    optionalSelected: ['product:audit'],
    npmAuthFileExists: false,
    envFilePath: path.join(rootDir, 'starforge.env'),
    npmAuthFilePath: path.join(rootDir, 'npm-token'),
  }
}

describe('install-browser-run planners', () => {
  it('fail: missing certificate stops unfinished and does not write nginx', async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-run-'))
    writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: CORE_PACKAGE_NAME }),
      'utf8',
    )
    assert.equal(treeIsAlreadyCorePackage(rootDir), true)

    const state: StubState = {
      envContents: null,
      npmToken: '',
      ownerEmail: null,
      certExists: false,
      keyExists: false,
      localHealth: true,
      publicHealth: true,
      nginxConfig: FORGE_NGINX_CONFIG,
      writtenNginx: '',
      nginxWrites: 0,
      createOwnerCalls: 0,
      starterCalls: 0,
      starterSawSeedFlag: false,
      unpackCalls: 0,
      writtenSecrets: {},
    }
    const host = createStubHost(state)
    // pathExists: both missing
    host.pathExists = () => false

    const result = await runInstallBrowser(
      baseRunInput(rootDir, validAnswers({ includeToken: true })),
      host,
    )

    assert.equal(result.ok, false)
    assert.equal(result.finished, false)
    assert.match(result.detail, /domain is not set up/i)
    assert.match(result.detail, /not finished/i)
    assert.equal(state.nginxWrites, 0)
    assert.equal(state.unpackCalls, 0)
    assert.equal(result.envAction, 'write')
    assert.ok(state.envContents)
  })

  it('fail: a starter error stops before the owner is created', async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-run-'))
    writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: CORE_PACKAGE_NAME }),
      'utf8',
    )

    const state: StubState = {
      envContents: null,
      npmToken: 'existing-token',
      ownerEmail: null,
      certExists: true,
      keyExists: true,
      localHealth: true,
      publicHealth: true,
      nginxConfig: FORGE_NGINX_CONFIG,
      writtenNginx: '',
      nginxWrites: 0,
      createOwnerCalls: 0,
      starterCalls: 0,
      starterSawSeedFlag: false,
      unpackCalls: 0,
      writtenSecrets: {},
    }
    const host = createStubHost(state)
    host.pathExists = () => true
    host.runStarter = async () => {
      state.starterCalls += 1
      throw new Error('starter failed: pages door unavailable')
    }

    const result = await runInstallBrowser(
      {
        ...baseRunInput(rootDir, validAnswers({ includeToken: false })),
        npmAuthFileExists: true,
      },
      host,
    )

    assert.equal(result.ok, false)
    assert.equal(result.finished, false)
    assert.match(result.detail, /starter failed/)
    assert.equal(state.starterCalls, 1)
    assert.equal(state.createOwnerCalls, 0)
    assert.equal(state.nginxWrites, 0)
  })

  it('fail: hostname absent from nginx leaves the install unfinished', async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-run-'))
    writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: CORE_PACKAGE_NAME }),
      'utf8',
    )

    const state: StubState = {
      envContents: null,
      npmToken: 'existing-token',
      ownerEmail: null,
      certExists: true,
      keyExists: true,
      localHealth: true,
      publicHealth: true,
      nginxConfig: OTHER_HOST_NGINX_CONFIG,
      writtenNginx: '',
      nginxWrites: 0,
      createOwnerCalls: 0,
      starterCalls: 0,
      starterSawSeedFlag: false,
      unpackCalls: 0,
      writtenSecrets: {},
    }
    const host = createStubHost(state)
    host.pathExists = () => true

    const result = await runInstallBrowser(
      {
        ...baseRunInput(rootDir, validAnswers({ includeToken: false })),
        npmAuthFileExists: true,
      },
      host,
    )

    assert.equal(result.ok, false)
    assert.equal(result.finished, false)
    assert.match(result.detail, /domain is not set up/i)
    assert.match(result.detail, /not finished/i)
    assert.equal(state.nginxWrites, 0)
    assert.equal(state.writtenNginx, '')
  })

  it('pass: second submit skips env secrets and owner signup', async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-run-'))
    writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: CORE_PACKAGE_NAME }),
      'utf8',
    )

    const state: StubState = {
      envContents: null,
      npmToken: 'existing-token',
      ownerEmail: null,
      certExists: true,
      keyExists: true,
      localHealth: true,
      publicHealth: true,
      nginxConfig: FORGE_NGINX_CONFIG,
      writtenNginx: '',
      nginxWrites: 0,
      createOwnerCalls: 0,
      starterCalls: 0,
      starterSawSeedFlag: false,
      unpackCalls: 0,
      writtenSecrets: {},
    }
    const host = createStubHost(state)
    host.pathExists = () => true

    const first = await runInstallBrowser(
      {
        ...baseRunInput(rootDir, validAnswers({ includeToken: false })),
        npmAuthFileExists: true,
      },
      host,
    )
    assert.equal(first.ok, true)
    assert.equal(first.finished, true)
    assert.equal(first.envAction, 'write')
    assert.equal(first.ownerAction, 'signup')
    assert.match(
      state.writtenNginx,
      /ssl_certificate \/etc\/letsencrypt\/live\/forge\.example\.com\/fullchain\.pem;/,
    )
    assert.match(
      state.writtenNginx,
      /ssl_certificate_key \/etc\/letsencrypt\/live\/forge\.example\.com\/privkey\.pem;/,
    )
    assert.match(state.writtenNginx, /proxy_pass http:\/\/127\.0\.0\.1:3000/)
    assert.match(state.writtenNginx, /client_max_body_size 12m/)
    assert.match(state.writtenNginx, /proxy_set_header X-Real-IP/)
    assert.equal(state.createOwnerCalls, 1)
    assert.ok(first.generatedOwnerPassword)
    assert.ok(first.secrets)
    const firstSecrets = { ...first.secrets }
    const firstEnv = state.envContents
    assert.ok(firstEnv)

    const second = await runInstallBrowser(
      {
        ...baseRunInput(rootDir, {
          ...validAnswers({ includeToken: false }),
          [INSTALL_FORM_FIELD_ID.ownerPassword]: 'should-not-create-second',
          [INSTALL_FORM_FIELD_ID.confirmPassword]: 'should-not-create-second',
        }),
        npmAuthFileExists: true,
      },
      host,
    )

    assert.equal(second.ok, true)
    assert.equal(second.finished, true)
    assert.equal(second.envAction, 'skip')
    assert.equal(second.ownerAction, 'skip')
    assert.equal(state.createOwnerCalls, 1)
    assert.equal(state.envContents, firstEnv)
    assert.equal(second.secrets?.payloadSecret, firstSecrets.payloadSecret)
    assert.equal(second.secrets?.betterAuthSecret, firstSecrets.betterAuthSecret)
    assert.equal(second.secrets?.payCredentialsKey, firstSecrets.payCredentialsKey)
    assert.equal(second.generatedOwnerPassword, undefined)
    assert.equal(state.nginxWrites, 2)
  })
})

describe('install-browser gated submit + runner', () => {
  it('fail: unfinished certificate stop shows admin-inline-error; listener stays up', async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-form-'))
    const gate = createInstallBrowserGate({
      rootDir,
      gatePassword: GATE_PASSWORD,
      npmAuthFileExists: false,
    })
    const gateRes = await handleInstallBrowserRequest(gate, {
      method: 'POST',
      url: '/',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `${INSTALL_GATE_PASSWORD_FIELD}=${encodeURIComponent(GATE_PASSWORD)}`,
    })
    const cookie = cookieFromSetCookie(gateRes.headers['set-cookie'])

    const runInstall: InstallBrowserRunner = async () =>
      ({
        ok: false,
        finished: false,
        detail: 'The domain is not set up. Install is not finished.',
        envAction: 'write',
        ownerAction: 'signup',
      }) satisfies InstallBrowserRunResult

    const posted = await handleInstallBrowserRequest(
      gate,
      {
        method: 'POST',
        url: '/',
        headers: {
          cookie,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: encodeForm(validAnswers({ includeToken: true })),
      },
      { runInstall },
    )
    assert.equal(posted.status, 200)
    assert.equal(posted.installFinished, undefined)
    assert.match(posted.body, /data-install-progress="running"/)

    await new Promise((resolve) => setImmediate(resolve))
    const res = await handleInstallBrowserRequest(gate, {
      method: 'GET',
      url: '/',
      headers: { cookie },
    })

    assert.equal(res.status, 400)
    assert.equal(res.installFinished, false)
    assert.match(res.body, /id="install-progress-log"/)
    assert.match(res.body, /admin-inline-error/)
    assert.match(res.body, /domain is not set up/i)
    assert.match(res.body, /not finished/i)
    const errorStatus = res.body.match(/id="install-progress-status"[\s\S]*?<\/div>/)?.[0] ?? ''
    assert.match(errorStatus, /admin-inline-error/)
    assert.doesNotMatch(errorStatus, /admin-inline-ok/)
  })

  it('pass: finished install shows generated password once and marks installFinished', async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-form-'))
    const gate = createInstallBrowserGate({
      rootDir,
      gatePassword: GATE_PASSWORD,
      npmAuthFileExists: true,
    })
    const gateRes = await handleInstallBrowserRequest(gate, {
      method: 'POST',
      url: '/',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `${INSTALL_GATE_PASSWORD_FIELD}=${encodeURIComponent(GATE_PASSWORD)}`,
    })
    const cookie = cookieFromSetCookie(gateRes.headers['set-cookie'])
    assert.ok(cookie.includes(INSTALL_GATE_COOKIE))

    const generated = 'generated-owner-password-once'
    const runInstall: InstallBrowserRunner = async () => ({
      ok: true,
      finished: true,
      detail: `Install finished. Generated owner password (shown once): ${generated}`,
      generatedOwnerPassword: generated,
      envAction: 'write',
      ownerAction: 'signup',
    })

    const posted = validAnswers({ includeToken: false })
    const postedRes = await handleInstallBrowserRequest(
      gate,
      {
        method: 'POST',
        url: '/',
        headers: {
          cookie,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: encodeForm(posted),
      },
      { runInstall },
    )
    assert.equal(postedRes.status, 200)
    assert.match(postedRes.body, /data-install-progress="running"/)

    await new Promise((resolve) => setImmediate(resolve))
    const res = await handleInstallBrowserRequest(gate, {
      method: 'GET',
      url: '/',
      headers: { cookie },
    })

    assert.equal(res.status, 200)
    assert.equal(res.installFinished, true)
    assert.match(res.body, /data-install-progress="ok"/)
    assert.match(res.body, /id="install-progress-log"/)
    assert.match(res.body, /admin-inline-ok/)
    assert.match(res.body, new RegExp(generated))
    assert.doesNotMatch(res.body, new RegExp(`name="${INSTALL_FORM_FIELD_ID.ownerPassword}"`))
    assert.equal(ENV_FILE_MODE, 0o640)
  })
})

function lastProgressById(
  events: InstallBrowserProgressEvent[],
): Map<string, InstallBrowserProgressEvent> {
  const last = new Map<string, InstallBrowserProgressEvent>()
  for (const event of events) last.set(event.id, event)
  return last
}

describe('install-browser progress log', () => {
  it('pass: a finished run reports each command, then marks it done', async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-run-'))
    writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: CORE_PACKAGE_NAME }),
      'utf8',
    )
    const state: StubState = {
      envContents: null,
      npmToken: 'existing-token',
      ownerEmail: null,
      certExists: true,
      keyExists: true,
      localHealth: true,
      publicHealth: true,
      nginxConfig: FORGE_NGINX_CONFIG,
      writtenNginx: '',
      nginxWrites: 0,
      createOwnerCalls: 0,
      starterCalls: 0,
      starterSawSeedFlag: false,
      unpackCalls: 0,
      writtenSecrets: {},
    }
    const host = createStubHost(state)
    host.pathExists = () => true
    const portOrder: string[] = []
    const startService = host.writeAndStartSystemd
    host.prepareServicePort = async () => {
      portOrder.push('release')
    }
    host.writeAndStartSystemd = async (opts) => {
      portOrder.push('start')
      await startService(opts)
    }
    const events: InstallBrowserProgressEvent[] = []
    const result = await runInstallBrowser(
      {
        ...baseRunInput(rootDir, validAnswers({ includeToken: false })),
        npmAuthFileExists: true,
        onProgress: (event) => events.push({ ...event }),
      },
      host,
    )

    assert.equal(result.ok, true)
    assert.equal(result.finished, true)
    assert.deepEqual(portOrder, ['release', 'start'])
    const last = lastProgressById(events)
    const doneLabels = [...last.values()].filter((event) => event.state === 'done').map((event) => event.label)
    assert.deepEqual(doneLabels, [
      INSTALL_BROWSER_PROGRESS_LABEL.preflight,
      INSTALL_BROWSER_PROGRESS_LABEL.unpack,
      INSTALL_BROWSER_PROGRESS_LABEL.npmCi,
      INSTALL_BROWSER_PROGRESS_LABEL.env,
      INSTALL_BROWSER_PROGRESS_LABEL.modulesSync,
      'npm run db:migrate',
      'npm run starter',
      INSTALL_BROWSER_PROGRESS_LABEL.owner,
      'npm run build',
      INSTALL_BROWSER_PROGRESS_LABEL.systemd,
      INSTALL_BROWSER_PROGRESS_LABEL.nginx,
      INSTALL_BROWSER_PROGRESS_LABEL.health,
    ])
    assert.equal(state.starterCalls, 1)
    assert.equal(state.starterSawSeedFlag, false)
    assert.equal([...last.values()].some((event) => event.state !== 'done'), false)
    const password = result.generatedOwnerPassword ?? ''
    assert.ok(password)
    for (const event of events) {
      assert.equal(event.label.includes(password), false)
      assert.equal(event.label.includes('existing-token'), false)
    }
  })

  it('fail: npm ci stops the log on that step and redacts secrets from the error', async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-run-'))
    writeFileSync(
      path.join(rootDir, 'package.json'),
      JSON.stringify({ name: CORE_PACKAGE_NAME }),
      'utf8',
    )
    const answers = validAnswers({ includeToken: true })
    const state: StubState = {
      envContents: null,
      npmToken: '',
      ownerEmail: null,
      certExists: true,
      keyExists: true,
      localHealth: true,
      publicHealth: true,
      nginxConfig: FORGE_NGINX_CONFIG,
      writtenNginx: '',
      nginxWrites: 0,
      createOwnerCalls: 0,
      starterCalls: 0,
      starterSawSeedFlag: false,
      unpackCalls: 0,
      writtenSecrets: {},
    }
    const host = createStubHost(state)
    host.runNpmCi = async () => {
      throw new Error(
        `npm ci failed: NODE_AUTH_TOKEN=${answers[INSTALL_FORM_FIELD_ID.githubToken]} ${answers[INSTALL_FORM_FIELD_ID.databaseUrl]}`,
      )
    }
    const events: InstallBrowserProgressEvent[] = []
    const result = await runInstallBrowser(
      {
        ...baseRunInput(rootDir, answers),
        onProgress: (event) => events.push({ ...event }),
      },
      host,
    )

    assert.equal(result.ok, false)
    assert.equal(result.finished, false)
    assert.match(result.detail, /npm ci failed/)
    assert.equal(result.detail.includes('ghp_test_token_not_real'), false)
    assert.equal(result.detail.includes('secret@'), false)
    assert.equal(result.detail.includes(answers[INSTALL_FORM_FIELD_ID.databaseUrl]!), false)
    const last = lastProgressById(events)
    assert.equal(last.get('npm-ci')?.state, 'failed')
    assert.equal(last.get('npm-ci')?.label, INSTALL_BROWSER_PROGRESS_LABEL.npmCi)
    assert.equal(last.get('preflight')?.state, 'done')
    assert.equal(last.has('modules-sync'), false)
    assert.equal(last.has('migrate'), false)
    assert.equal(last.has('build'), false)
    for (const event of events) {
      assert.equal(event.label.includes('ghp_test_token_not_real'), false)
      assert.equal(event.label.includes('secret@'), false)
    }
  })

  it('pass: the open page lists the running command and keeps finished ones', async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-form-'))
    const gate = createInstallBrowserGate({
      rootDir,
      gatePassword: GATE_PASSWORD,
      npmAuthFileExists: true,
    })
    const gateRes = await handleInstallBrowserRequest(gate, {
      method: 'POST',
      url: '/',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `${INSTALL_GATE_PASSWORD_FIELD}=${encodeURIComponent(GATE_PASSWORD)}`,
    })
    const cookie = cookieFromSetCookie(gateRes.headers['set-cookie'])
    let release: (result: InstallBrowserRunResult) => void = () => {}
    let seen: InstallBrowserRunInput | null = null
    const runInstall: InstallBrowserRunner = (input) => {
      seen = input
      input.onProgress?.({ id: 'npm-ci', label: 'npm ci', state: 'done' })
      input.onProgress?.({
        id: 'modules-sync',
        label: 'npm run modules:sync',
        state: 'running',
      })
      return new Promise((resolve) => {
        release = resolve
      })
    }

    const posted = await handleInstallBrowserRequest(
      gate,
      {
        method: 'POST',
        url: '/',
        headers: {
          cookie,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: encodeForm(validAnswers({ includeToken: false })),
      },
      { runInstall },
    )

    assert.ok(seen)
    assert.equal(posted.status, 200)
    assert.equal(posted.installFinished, undefined)
    assert.match(posted.body, /admin-section admin-layouts-full/)
    assert.match(posted.body, /admin-sidebar/)
    assert.match(posted.body, /page-settings-panel/)
    assert.match(posted.body, /id="install-progress-log"/)
    assert.match(posted.body, /done - npm ci/)
    assert.match(posted.body, /running - npm run modules:sync/)
    assert.doesNotMatch(posted.body, /location\.reload/)
    assert.doesNotMatch(posted.body, /http-equiv="refresh"/)
    const runningStatus = posted.body.match(/id="install-progress-status"[\s\S]*?<\/div>/)?.[0] ?? ''
    assert.doesNotMatch(runningStatus, /admin-inline-error/)
    assert.doesNotMatch(posted.body, /<progress/)

    await new Promise((resolve) => setImmediate(resolve))
    assert.ok(seen)
    const started = await handleInstallBrowserRequest(gate, {
      method: 'GET',
      url: '/',
      headers: { cookie },
    })
    assert.match(started.body, /done - npm ci/)
    assert.match(started.body, /100%/)
    assert.match(started.body, /running - npm run modules:sync/)
    assert.match(started.body, /install-progress-text/)

    const live = await handleInstallBrowserRequest(gate, {
      method: 'GET',
      url: INSTALL_BROWSER_PROGRESS_PATH,
      headers: { cookie },
    })
    const liveDoc = JSON.parse(live.body) as {
      phase: string
      steps: { label: string; state: string }[]
      detail: string
    }
    assert.equal(liveDoc.phase, 'running')
    assert.equal(liveDoc.steps[0]?.state, 'done')
    assert.equal(liveDoc.steps[0]?.label, 'npm ci')
    assert.equal(liveDoc.steps[1]?.state, 'running')
    assert.equal(liveDoc.steps[1]?.label, 'npm run modules:sync')
    assert.equal(live.installFinished, undefined)

    release({
      ok: true,
      finished: true,
      detail: 'Install finished.',
      envAction: 'write',
      ownerAction: 'signup',
    })
    await Promise.resolve()

    const status = await handleInstallBrowserRequest(gate, {
      method: 'GET',
      url: INSTALL_BROWSER_PROGRESS_PATH,
      headers: { cookie },
    })
    const doneDoc = JSON.parse(status.body) as {
      phase: string
      steps: { label: string; state: string }[]
    }
    assert.equal(doneDoc.phase, 'ok')
    assert.equal(status.installFinished, true)
    assert.equal(doneDoc.steps.every((step) => step.state === 'done'), true)

    const page = await handleInstallBrowserRequest(gate, {
      method: 'GET',
      url: '/',
      headers: { cookie },
    })
    assert.equal(page.status, 200)
    assert.match(page.body, /admin-inline-ok/)
    assert.match(page.body, /Install finished/)
    assert.match(page.body, /done - npm ci/)
    assert.match(page.body, /done - npm run modules:sync/)
  })

  it('fail: a failed step keeps the log and shows admin-inline-error without secrets', async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-form-'))
    const gate = createInstallBrowserGate({
      rootDir,
      gatePassword: GATE_PASSWORD,
      npmAuthFileExists: false,
    })
    const gateRes = await handleInstallBrowserRequest(gate, {
      method: 'POST',
      url: '/',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `${INSTALL_GATE_PASSWORD_FIELD}=${encodeURIComponent(GATE_PASSWORD)}`,
    })
    const cookie = cookieFromSetCookie(gateRes.headers['set-cookie'])
    const answers = validAnswers({ includeToken: true })
    let release: (result: InstallBrowserRunResult) => void = () => {}
    const runInstall: InstallBrowserRunner = (input) => {
      input.onProgress?.({ id: 'npm-ci', label: 'npm ci', state: 'done' })
      input.onProgress?.({
        id: 'migrate',
        label: 'npm run db:migrate',
        state: 'running',
      })
      return new Promise((resolve) => {
        release = resolve
      })
    }

    await handleInstallBrowserRequest(
      gate,
      {
        method: 'POST',
        url: '/',
        headers: {
          cookie,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: encodeForm(answers),
      },
      { runInstall },
    )

    const token = answers[INSTALL_FORM_FIELD_ID.githubToken] ?? ''
    const databaseUrl = answers[INSTALL_FORM_FIELD_ID.databaseUrl] ?? ''
    await new Promise((resolve) => setImmediate(resolve))
    release({
      ok: false,
      finished: false,
      detail: `npm run db:migrate failed: NODE_AUTH_TOKEN=${token} ${databaseUrl}`,
    })
    await Promise.resolve()

    const status = await handleInstallBrowserRequest(gate, {
      method: 'GET',
      url: INSTALL_BROWSER_PROGRESS_PATH,
      headers: { cookie },
    })
    const doc = JSON.parse(status.body) as {
      phase: string
      detail: string
      steps: { id: string; state: string; label: string }[]
    }
    assert.equal(doc.phase, 'error')
    assert.equal(status.installFinished, undefined)
    assert.match(doc.detail, /db:migrate failed/)
    assert.equal(doc.detail.includes(token), false)
    assert.equal(doc.detail.includes('secret@'), false)
    assert.equal(doc.detail.includes(databaseUrl), false)
    assert.equal(doc.steps.find((step) => step.id === 'npm-ci')?.state, 'done')
    assert.equal(doc.steps.find((step) => step.id === 'migrate')?.state, 'failed')

    const page = await handleInstallBrowserRequest(gate, {
      method: 'GET',
      url: '/',
      headers: { cookie },
    })
    assert.equal(page.status, 400)
    assert.equal(page.installFinished, false)
    assert.match(page.body, /admin-inline-error/)
    assert.match(page.body, /admin-section admin-layouts-full/)
    const failedStatus = page.body.match(/id="install-progress-status"[\s\S]*?<\/div>/)?.[0] ?? ''
    assert.match(failedStatus, /admin-inline-error/)
    assert.doesNotMatch(failedStatus, /admin-inline-ok/)
    const errorText = page.body.match(/class="admin-inline-error"[^>]*>([^<]*)</)?.[1] ?? ''
    assert.match(errorText, /db:migrate failed/)
    assert.equal(errorText.includes(token), false)
    assert.equal(errorText.includes('secret@'), false)
    const log = page.body.match(/id="install-progress-log"[\s\S]*?<\/ul>/)?.[0] ?? ''
    assert.match(log, /done - npm ci/)
    assert.match(log, /100%/)
    assert.match(log, /failed - npm run db:migrate/)
    assert.match(log, /class="install-progress-error"/)
    assert.match(log, /db:migrate failed/)
    assert.equal(log.includes(token), false)
    assert.equal(log.includes('secret@'), false)
  })
})

describe('install command capture', () => {
  it('pass: a running command leaves the event loop free', async () => {
    let ticked = false
    const pending = runCapture(process.execPath, ['-e', 'setTimeout(() => {}, 250)'])
    setTimeout(() => {
      ticked = true
    }, 20)
    const result = await pending
    assert.equal(result.ok, true)
    assert.equal(ticked, true)
  })

  it('fail: a missing command is reported and does not throw', async () => {
    const result = await runCapture('starforge-missing-command-xyz', [])
    assert.equal(result.ok, false)
    assert.equal(result.status, null)
    assert.match(result.stderr, /ENOENT|not found|spawn/i)
  })
})
