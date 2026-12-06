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
  INSTALL_GATE_COOKIE,
  INSTALL_GATE_PASSWORD_FIELD,
  createInstallBrowserGate,
  handleInstallBrowserRequest,
} from './lib/install-browser.mts'
import {
  runInstallBrowser,
  treeIsAlreadyCorePackage,
  type InstallBrowserRunHost,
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

    const res = await handleInstallBrowserRequest(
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

    assert.equal(res.status, 400)
    assert.equal(res.installFinished, false)
    assert.match(res.body, /admin-inline-error/)
    assert.match(res.body, /domain is not set up/i)
    assert.match(res.body, /not finished/i)
    assert.doesNotMatch(res.body, /admin-inline-ok/)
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
    const res = await handleInstallBrowserRequest(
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

    assert.equal(res.status, 200)
    assert.equal(res.installFinished, true)
    assert.match(res.body, /admin-inline-ok/)
    assert.match(res.body, new RegExp(generated))
    // Password must not be put back into the password input.
    assert.doesNotMatch(
      res.body,
      new RegExp(`name="${INSTALL_FORM_FIELD_ID.ownerPassword}"[^>]*value="${generated}"`),
    )
    assert.match(
      res.body,
      new RegExp(`name="${INSTALL_FORM_FIELD_ID.ownerPassword}" value=""`),
    )
    assert.equal(ENV_FILE_MODE, 0o640)
  })
})
