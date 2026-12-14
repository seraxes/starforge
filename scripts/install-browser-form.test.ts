/**
 * Browser installer form validation tests (B3) + runner call wiring (B4).
 * Handler + validators only — no port bind, no Postgres / systemd / live install.
 */
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import { DEFAULT_PACK_MODULE_IDS } from './lib/install-configure.mts'
import {
  INSTALL_FORM_FIELD_ID,
  buildInstallFormFields,
} from './lib/install-form.mts'
import {
  INSTALL_FORM_ACCEPTED_DETAIL,
  INSTALL_GATE_COOKIE,
  INSTALL_GATE_PASSWORD_FIELD,
  collectInstallFormModuleSelection,
  createInstallBrowserGate,
  handleInstallBrowserRequest,
  validateInstallBrowserForm,
} from './lib/install-browser.mts'
import type {
  InstallBrowserRunInput,
  InstallBrowserRunResult,
  InstallBrowserRunner,
} from './lib/install-browser-run.mts'

const GATE_PASSWORD = 'test-gate-password-once'

function cookieFromSetCookie(setCookie: string | undefined): string {
  assert.ok(setCookie, 'expected Set-Cookie')
  return setCookie.split(';')[0] ?? ''
}

async function openGatedSession(npmAuthFileExists = false): Promise<{
  gate: ReturnType<typeof createInstallBrowserGate>
  cookie: string
}> {
  const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-form-'))
  const gate = createInstallBrowserGate({
    rootDir,
    gatePassword: GATE_PASSWORD,
    npmAuthFileExists,
  })
  const res = await handleInstallBrowserRequest(gate, {
    method: 'POST',
    url: '/',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `${INSTALL_GATE_PASSWORD_FIELD}=${encodeURIComponent(GATE_PASSWORD)}`,
  })
  assert.equal(res.status, 200)
  assert.ok(res.headers['set-cookie']?.includes(`${INSTALL_GATE_COOKIE}=`))
  return { gate, cookie: cookieFromSetCookie(res.headers['set-cookie']) }
}

function encodeForm(values: Record<string, string>): string {
  return Object.entries(values)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&')
}

/** Answers the terminal accepts (blank owner password + remote DATABASE_URL). */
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

describe('install-browser form validation', () => {
  it('fail: refuses a non-https site URL', () => {
    const fields = buildInstallFormFields({ npmAuthFileExists: true })
    const posted = {
      ...validAnswers({ includeToken: false }),
      [INSTALL_FORM_FIELD_ID.siteUrl]: 'http://insecure.example.com',
    }
    const result = validateInstallBrowserForm({ fields, posted })
    assert.equal(result.ok, false)
    assert.match(result.detail, /https/i)
  })

  it('fail: refuses a posted drop of a default-pack id', () => {
    const fields = buildInstallFormFields({ npmAuthFileExists: true })
    const droppedId = DEFAULT_PACK_MODULE_IDS[0]!
    const posted = {
      ...validAnswers({ includeToken: false }),
      [`module:${droppedId}`]: '0',
    }
    const modules = collectInstallFormModuleSelection(fields, posted)
    assert.ok(modules.attemptedDropDefault.includes(droppedId))

    const result = validateInstallBrowserForm({ fields, posted })
    assert.equal(result.ok, false)
    assert.match(result.detail, /cannot be turned off/i)
  })

  it('fail: refuses a password mismatch', () => {
    const fields = buildInstallFormFields({ npmAuthFileExists: true })
    const posted = {
      ...validAnswers({ includeToken: false }),
      [INSTALL_FORM_FIELD_ID.ownerPassword]: 'long-enough',
      [INSTALL_FORM_FIELD_ID.confirmPassword]: 'different-value',
    }
    const result = validateInstallBrowserForm({ fields, posted })
    assert.equal(result.ok, false)
    assert.match(result.detail, /match/i)
  })

  it('pass: terminal-accepted answers succeed, including blank password and remote DATABASE_URL', () => {
    const fields = buildInstallFormFields({ npmAuthFileExists: false })
    const posted = validAnswers({ includeToken: true })
    const result = validateInstallBrowserForm({ fields, posted })
    assert.equal(result.ok, true)
    assert.equal(result.detail, INSTALL_FORM_ACCEPTED_DETAIL)
    assert.ok(result.selected)
    for (const id of DEFAULT_PACK_MODULE_IDS) {
      assert.ok(result.selected.includes(id), id)
    }
    assert.ok(result.selected.includes('product:audit'))
    assert.match(posted[INSTALL_FORM_FIELD_ID.databaseUrl]!, /db\.internal/)
    assert.equal(posted[INSTALL_FORM_FIELD_ID.ownerPassword], '')
  })

  it('pass: gated submit with valid answers calls the injected runner', async () => {
    const { gate, cookie } = await openGatedSession(false)
    const posted = validAnswers({ includeToken: true })
    let runnerCalls = 0
    const seen: { input?: InstallBrowserRunInput } = {}
    const runInstall: InstallBrowserRunner = async (input) => {
      runnerCalls += 1
      seen.input = input
      return {
        ok: true,
        finished: true,
        detail: 'Install finished.',
        envAction: 'write',
        ownerAction: 'signup',
      } satisfies InstallBrowserRunResult
    }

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
    assert.match(res.body, /data-install-progress="running"/)
    assert.match(res.body, /admin-section admin-layouts-full/)
    assert.match(res.body, /admin-sidebar/)

    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(runnerCalls, 1)
    const ran = seen.input
    if (!ran) throw new Error('runner was not called')
    assert.equal(ran.rootDir, gate.rootDir)

    const done = await handleInstallBrowserRequest(gate, {
      method: 'GET',
      url: '/',
      headers: { cookie },
    })
    assert.equal(done.status, 200)
    assert.equal(done.installFinished, true)
    assert.match(done.body, /data-install-progress="ok"/)
    assert.match(done.body, /id="install-progress-log"/)
    assert.match(done.body, /admin-inline-ok/)
    assert.match(done.body, /Install finished/)
    const doneStatus = done.body.match(/id="install-progress-status"[\s\S]*?<\/div>/)?.[0] ?? ''
    assert.match(doneStatus, /admin-inline-ok/)
    assert.doesNotMatch(doneStatus, /admin-inline-error/)
    assert.doesNotMatch(done.body, /does not run yet/)
    assert.doesNotMatch(done.body, /name="database-url"/)
    assert.doesNotMatch(done.body, /location\.reload/)
  })

  it('fail: gated submit with bad URL redisplays admin-inline-error and does not call the runner', async () => {
    const { gate, cookie } = await openGatedSession(false)
    let runnerCalls = 0
    const runInstall: InstallBrowserRunner = async () => {
      runnerCalls += 1
      return { ok: true, finished: true, detail: 'should not run' }
    }
    const posted = {
      ...validAnswers({ includeToken: true }),
      [INSTALL_FORM_FIELD_ID.siteUrl]: 'http://bad.example.com',
    }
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

    assert.equal(runnerCalls, 0)
    assert.equal(res.status, 400)
    assert.equal(res.installFinished, undefined)
    assert.match(res.body, /admin-inline-error/)
    assert.doesNotMatch(res.body, /admin-inline-ok/)
    assert.doesNotMatch(res.body, /Install finished/)
  })
})
