/**
 * Browser installer gate tests (B2) + past-gate form presence (B3).
 * Handler only — no port bind, no preflight / npm ci / migrate / systemd.
 */
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import {
  INSTALL_FORM_FIELD_ID,
  buildInstallFormFields,
} from './lib/install-form.mts'
import {
  INSTALL_BROWSER_CHROME_CSS,
  INSTALL_GATE_COOKIE,
  INSTALL_GATE_PASSWORD_FIELD,
  createInstallBrowserGate,
  handleInstallBrowserRequest,
  parseCookieHeader,
  renderInstallGatePage,
} from './lib/install-browser.mts'

const GATE_PASSWORD = 'test-gate-password-once'

function cookieFromSetCookie(setCookie: string | undefined): string {
  assert.ok(setCookie, 'expected Set-Cookie')
  const first = setCookie.split(';')[0] ?? ''
  return first
}

/** Gate Set-Cookie must ship Secure with HttpOnly and SameSite=Strict. */
function assertInstallGateCookieFlags(setCookie: string): void {
  assert.match(setCookie, /HttpOnly/i)
  assert.match(setCookie, /SameSite=Strict/i)
  assert.match(setCookie, /(?:^|;\s*)Secure(?:\s*;|$)/i)
}

describe('install-browser gate', () => {
  it('fail: request with no gate password sees only the gate page', async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-'))
    const gate = createInstallBrowserGate({ rootDir, gatePassword: GATE_PASSWORD })
    const res = await handleInstallBrowserRequest(gate, {
      method: 'GET',
      url: '/',
      headers: {},
    })

    assert.equal(res.status, 200)
    assert.match(res.body, /admin-section admin-layouts-full/)
    assert.match(res.body, /admin-sidebar/)
    assert.match(res.body, /admin-body/)
    assert.match(res.body, /lede admin-lede/)
    assert.match(res.body, /settings-field/)
    assert.match(res.body, /page-settings-actions/)
    assert.match(res.body, /gantry-toolbar-btn-save/)
    assert.match(res.body, new RegExp(`name="${INSTALL_GATE_PASSWORD_FIELD}"`))
    assert.match(res.body, /styles\.css/)
    assert.match(res.body, new RegExp(INSTALL_BROWSER_CHROME_CSS.replace(/\./g, '\\.')))
    assert.equal(gate.sessions.size, 0)
    assert.equal(res.headers['set-cookie'], undefined)

    for (const id of Object.values(INSTALL_FORM_FIELD_ID)) {
      assert.equal(
        res.body.includes(id),
        false,
        `ungated response must not include install-form id ${id}`,
      )
    }
    for (const field of buildInstallFormFields({ npmAuthFileExists: false })) {
      assert.equal(
        res.body.includes(field.id),
        false,
        `ungated response must not include field id ${field.id}`,
      )
    }
  })

  it('pass: correct gate password sets an in-memory session and shows the install form', async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-'))
    const gate = createInstallBrowserGate({
      rootDir,
      gatePassword: GATE_PASSWORD,
      npmAuthFileExists: true,
    })
    const res = await handleInstallBrowserRequest(gate, {
      method: 'POST',
      url: '/',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `${INSTALL_GATE_PASSWORD_FIELD}=${encodeURIComponent(GATE_PASSWORD)}`,
    })

    assert.equal(res.status, 200)
    assert.equal(gate.sessions.size, 1)
    assert.ok(res.headers['set-cookie']?.includes(`${INSTALL_GATE_COOKIE}=`))
    assertInstallGateCookieFlags(res.headers['set-cookie']!)
    assert.doesNotMatch(res.body, new RegExp(`name="${INSTALL_GATE_PASSWORD_FIELD}"`))
    assert.doesNotMatch(res.body, new RegExp(GATE_PASSWORD))
    assert.match(res.body, /admin-section admin-layouts-full/)
    assert.match(res.body, /admin-settings-mosaic/)
    assert.match(res.body, /page-settings-panel/)
    assert.match(res.body, /name="database-url"/)
    assert.match(res.body, /name="owner-email"/)
    assert.match(res.body, /settings-field settings-flag/)
    assert.match(res.body, /gantry-toolbar-btn-save/)

    // Behind the gate the form is shown (core install fields).
    assert.match(res.body, new RegExp(`name="${INSTALL_FORM_FIELD_ID.siteUrl}"`))
    assert.match(res.body, new RegExp(`name="${INSTALL_FORM_FIELD_ID.databaseUrl}"`))
    assert.match(res.body, new RegExp(`name="${INSTALL_FORM_FIELD_ID.ownerPassword}"`))
    assert.match(res.body, /type="password"/)
    // Token field stays off when npm-token is present.
    assert.doesNotMatch(
      res.body,
      new RegExp(`name="${INSTALL_FORM_FIELD_ID.githubToken}"`),
    )

    const cookie = cookieFromSetCookie(res.headers['set-cookie'])
    const again = await handleInstallBrowserRequest(gate, {
      method: 'GET',
      url: '/',
      headers: { cookie },
    })
    assert.equal(again.status, 200)
    assert.doesNotMatch(again.body, new RegExp(`name="${INSTALL_GATE_PASSWORD_FIELD}"`))
    assert.match(again.body, /name="database-url"/)
  })

  it('fail: wrong password shows admin-inline-error and no session; password not written to env file', async () => {
    const rootDir = mkdtempSync(path.join(tmpdir(), 'sf-install-browser-'))
    const envPath = path.join(rootDir, 'starforge.env')
    writeFileSync(envPath, 'DATABASE_URL=postgresql://example\n', 'utf8')
    const before = readFileSync(envPath, 'utf8')

    const gate = createInstallBrowserGate({ rootDir, gatePassword: GATE_PASSWORD })
    const res = await handleInstallBrowserRequest(gate, {
      method: 'POST',
      url: '/',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `${INSTALL_GATE_PASSWORD_FIELD}=wrong-password`,
    })

    assert.equal(res.status, 401)
    assert.match(res.body, /admin-inline-error/)
    assert.match(res.body, new RegExp(`name="${INSTALL_GATE_PASSWORD_FIELD}"`))
    assert.equal(gate.sessions.size, 0)
    assert.equal(res.headers['set-cookie'], undefined)

    const after = readFileSync(envPath, 'utf8')
    assert.equal(after, before)
    assert.equal(after.includes(GATE_PASSWORD), false)
    assert.equal(after.includes('wrong-password'), false)

    const npmTokenPath = path.join(rootDir, 'npm-token')
    assert.equal(existsSync(npmTokenPath), false)

    // Gate page HTML helper also never embeds the real password.
    assert.doesNotMatch(renderInstallGatePage({ error: 'Wrong password.' }), new RegExp(GATE_PASSWORD))
  })

  it('pass: parseCookieHeader reads the gate session cookie', () => {
    const parsed = parseCookieHeader(`${INSTALL_GATE_COOKIE}=abc%2F123; Path=/`)
    assert.equal(parsed[INSTALL_GATE_COOKIE], 'abc/123')
  })

  it('fail: gate cookie flags without Secure do not satisfy the Secure assertion', () => {
    const withoutSecure = `${INSTALL_GATE_COOKIE}=tok; Path=/; HttpOnly; SameSite=Strict`
    assert.throws(() => assertInstallGateCookieFlags(withoutSecure))
  })
})
