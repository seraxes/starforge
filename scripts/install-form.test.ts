/**
 * Installer shared form field model tests (B1).
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { DEFAULT_NPM_AUTH_FILE_PATH } from './lib/install-core.mts'
import {
  CONSENT_MODULE_ID,
  DEFAULT_PACK_MODULE_IDS,
  INSTALLER_OPTIONAL_MODULE_IDS,
} from './lib/install-configure.mts'
import {
  INSTALL_FORM_FIELD_ID,
  assertInstallFormOwnerPassword,
  assertSiteUrl,
  buildInstallFormFields,
  findInstallFormField,
  listInstallFormCheckboxModuleIds,
  listInstallFormLockedModuleIds,
} from './lib/install-form.mts'

describe('install-form field model', () => {
  it('pass: checkbox ids match INSTALLER_OPTIONAL_MODULE_IDS exactly', () => {
    const fields = buildInstallFormFields({ npmAuthFileExists: true })
    const checkboxIds = listInstallFormCheckboxModuleIds(fields)
    assert.deepEqual(checkboxIds, [...INSTALLER_OPTIONAL_MODULE_IDS])
  })

  it('fail: no DEFAULT_PACK_MODULE_IDS id is offered as a checkbox', () => {
    const fields = buildInstallFormFields({ npmAuthFileExists: true })
    const checkboxIds = new Set(listInstallFormCheckboxModuleIds(fields))
    for (const id of DEFAULT_PACK_MODULE_IDS) {
      assert.equal(
        checkboxIds.has(id),
        false,
        `default-pack id must not be a checkbox: ${id}`,
      )
    }
    assert.equal(checkboxIds.has(CONSENT_MODULE_ID), false)
  })

  it('pass: default-pack ids (including Consent) are locked', () => {
    const fields = buildInstallFormFields({ npmAuthFileExists: true })
    const lockedIds = listInstallFormLockedModuleIds(fields)
    assert.deepEqual(lockedIds, [...DEFAULT_PACK_MODULE_IDS])
    assert.ok(lockedIds.includes(CONSENT_MODULE_ID))
  })

  it('pass: GitHub Packages token field is present when npm-token file is missing', () => {
    const fields = buildInstallFormFields({ npmAuthFileExists: false })
    const token = findInstallFormField(fields, INSTALL_FORM_FIELD_ID.githubToken)
    assert.ok(token)
    assert.equal(token.kind, 'password')
    assert.equal(token.secret, true)
    assert.equal(token.neverArgv, true)
    assert.equal(token.neverStarforgeEnv, true)
    assert.match(token.terminalPrompt, /GitHub Packages token/)
  })

  it('pass: GitHub Packages token field is absent when npm-token file exists', () => {
    const fields = buildInstallFormFields({ npmAuthFileExists: true })
    assert.equal(
      findInstallFormField(fields, INSTALL_FORM_FIELD_ID.githubToken),
      undefined,
    )
  })

  it('pass: fixed fields stay in the documented order before modules', () => {
    const fields = buildInstallFormFields({ npmAuthFileExists: false })
    const ids = fields.map((field) => field.id)
    const expectedPrefix = [
      INSTALL_FORM_FIELD_ID.siteUrl,
      INSTALL_FORM_FIELD_ID.databaseUrl,
      INSTALL_FORM_FIELD_ID.redisUrl,
      INSTALL_FORM_FIELD_ID.ownerEmail,
      INSTALL_FORM_FIELD_ID.ownerName,
      INSTALL_FORM_FIELD_ID.ownerPassword,
      INSTALL_FORM_FIELD_ID.confirmPassword,
      INSTALL_FORM_FIELD_ID.githubToken,
    ]
    assert.deepEqual(ids.slice(0, expectedPrefix.length), expectedPrefix)
  })

  it('fail: a TLS field id is not offered', () => {
    for (const npmAuthFileExists of [true, false]) {
      const fields = buildInstallFormFields({ npmAuthFileExists })
      const ids = fields.map((field) => field.id)
      assert.equal(ids.includes('tls-cert'), false)
      assert.equal(ids.includes('tls-key'), false)
    }
    const known = Object.values(INSTALL_FORM_FIELD_ID) as string[]
    assert.equal(known.includes('tls-cert'), false)
    assert.equal(known.includes('tls-key'), false)
  })

  it('pass: token path constant stays DEFAULT_NPM_AUTH_FILE_PATH', () => {
    assert.equal(DEFAULT_NPM_AUTH_FILE_PATH, '/etc/starforge/npm-token')
  })

  it('pass: site URL uses the same https-only rule as normalizeSiteUrl', () => {
    const ok = assertSiteUrl('https://example.com/')
    assert.equal(ok.ok, true)
    assert.equal(ok.url, 'https://example.com')

    const http = assertSiteUrl('http://example.com')
    assert.equal(http.ok, false)
    assert.match(http.detail, /https/)
  })

  it('pass: blank owner password is allowed; typed password needs min length + confirm', () => {
    assert.equal(assertInstallFormOwnerPassword('', '').ok, true)

    const short = assertInstallFormOwnerPassword('short', 'short')
    assert.equal(short.ok, false)

    const mismatch = assertInstallFormOwnerPassword('long-enough', 'different')
    assert.equal(mismatch.ok, false)

    const match = assertInstallFormOwnerPassword('long-enough', 'long-enough')
    assert.equal(match.ok, true)
  })
})
