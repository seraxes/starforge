/**
 * Install identity: public health has no module list, forwarded requests
 * do not get one, and a site-settings off toggle is not a failed boot.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'

import {
  ALLOWLISTED_MODULE_IDS,
  FIXED_REQUIRED_MODULE_IDS,
  MODULE_REQUIRES,
} from '@/generated/module-registry'

import {
  BOOT_MISMATCH_DETAIL,
  assessRegistryAllowlistBoot,
  healthHttpResult,
  installIdentityMatches,
  installIdentityMismatchReason,
  parseAllowlistedModuleIdsSource,
  parseInstallIdentityJson,
  requestArrivedThroughForwardedHeaders,
} from './install-identity'

const TIMESTAMP = '2026-12-13T00:00:00.000Z'

describe('public health stays free of the module list', () => {
  it('pass: public body is ok, service, and database', () => {
    const result = healthHttpResult({
      audience: 'public',
      forwarded: false,
      databaseUp: true,
      bootOk: true,
      buildId: 'build-1',
      modules: ['product:media', 'notice-bar'],
      timestamp: TIMESTAMP,
    })
    assert.equal(result.status, 200)
    assert.deepEqual(result.body, {
      ok: true,
      service: 'starforge-core',
      database: 'up',
      timestamp: TIMESTAMP,
    })
    assert.equal('modules' in result.body, false)
    assert.equal('buildId' in result.body, false)
  })

  it('fail: a torn allowlist fails the public check closed without listing modules', () => {
    const result = healthHttpResult({
      audience: 'public',
      forwarded: false,
      databaseUp: true,
      bootOk: false,
      buildId: 'build-1',
      modules: ['product:media'],
      timestamp: TIMESTAMP,
    })
    assert.equal(result.status, 503)
    assert.equal(result.body.ok, false)
    assert.equal(result.body.database, 'up')
    assert.equal(result.body.error, BOOT_MISMATCH_DETAIL)
    assert.equal('modules' in result.body, false)
    assert.equal('buildId' in result.body, false)
  })
})

describe('loopback install check', () => {
  it('pass: a direct request reports the build id and compiled allowlist ids', () => {
    const headers = new Headers()
    assert.equal(requestArrivedThroughForwardedHeaders(headers), false)
    const result = healthHttpResult({
      audience: 'install',
      forwarded: false,
      databaseUp: true,
      bootOk: true,
      buildId: 'build-new',
      modules: ['notice-bar', 'product:media'],
      timestamp: TIMESTAMP,
    })
    assert.equal(result.status, 200)
    assert.equal(result.body.ok, true)
    assert.equal('buildId' in result.body && result.body.buildId, 'build-new')
    assert.deepEqual(
      'modules' in result.body ? result.body.modules : [],
      ['notice-bar', 'product:media'],
    )
  })

  it('pass: Next synthetic loopback forwarded headers still report the build id', () => {
    const headers = new Headers({
      'x-forwarded-for': '127.0.0.1',
      'x-forwarded-proto': 'http',
      'x-forwarded-host': '127.0.0.1:3000',
      'x-forwarded-port': '3000',
    })
    assert.equal(requestArrivedThroughForwardedHeaders(headers), false)
    assert.equal(
      requestArrivedThroughForwardedHeaders(new Headers({ 'x-forwarded-for': '::ffff:127.0.0.1' })),
      false,
    )
    assert.equal(
      requestArrivedThroughForwardedHeaders(new Headers({ 'x-forwarded-for': '::1' })),
      false,
    )
  })

  it('fail: nginx X-Real-IP or a public X-Forwarded-For does not get the module list', () => {
    const headers = new Headers({
      'X-Real-IP': '203.0.113.4',
      'X-Forwarded-For': '203.0.113.4',
      'X-Forwarded-Proto': 'https',
      'X-Forwarded-Host': 'example.com',
    })
    assert.equal(requestArrivedThroughForwardedHeaders(headers), true)
    assert.equal(
      requestArrivedThroughForwardedHeaders(new Headers({ 'x-forwarded-for': '203.0.113.4' })),
      true,
    )
    assert.equal(
      requestArrivedThroughForwardedHeaders(new Headers({ forwarded: 'for=203.0.113.4' })),
      true,
    )
    const result = healthHttpResult({
      audience: 'install',
      forwarded: true,
      databaseUp: true,
      bootOk: true,
      buildId: 'build-new',
      modules: ['product:media'],
      timestamp: TIMESTAMP,
    })
    assert.equal(result.body.ok, true)
    assert.equal(result.body.service, 'starforge-core')
    assert.equal(result.body.database, 'up')
    assert.equal('modules' in result.body, false)
    assert.equal('buildId' in result.body, false)
  })

  it('fail: a build id or allowlist mismatch is not the release', () => {
    const expected = { buildId: 'build-new', modules: ['notice-bar', 'product:media'] }
    assert.equal(
      installIdentityMatches(
        { ok: true, buildId: 'build-new', modules: ['product:media', 'notice-bar'] },
        expected,
      ),
      true,
    )
    assert.equal(
      installIdentityMatches(
        { ok: true, buildId: 'build-old', modules: ['notice-bar', 'product:media'] },
        expected,
      ),
      false,
    )
    assert.equal(
      installIdentityMatches(
        { ok: true, buildId: 'build-new', modules: ['notice-bar'] },
        expected,
      ),
      false,
    )
    assert.equal(installIdentityMatches({ ok: false, buildId: 'build-new', modules: [] }, expected), false)
    assert.equal(installIdentityMatches('<html>502 Bad Gateway</html>', expected), false)
    assert.equal(
      installIdentityMismatchReason({ ok: true, service: 'starforge-core', database: 'up' }, expected),
      'install health omitted the build id',
    )
  })
})

describe('registry boot check', () => {
  const requires = {
    'product:media': [],
    'product:forms': ['product:media'],
    'notice-bar': [],
  }

  it('pass: compiled ids match the allowlist file', () => {
    const boot = assessRegistryAllowlistBoot({
      compiledIds: ['notice-bar', 'product:forms', 'product:media'],
      fixedRequiredIds: ['product:media'],
      requires,
      allowlistFile: { modules: ['notice-bar', 'product:forms'] },
    })
    assert.equal(boot.ok, true)
  })

  it('fail: compiled ids that differ from the allowlist file fail closed', () => {
    const boot = assessRegistryAllowlistBoot({
      compiledIds: ['product:forms', 'product:media'],
      fixedRequiredIds: ['product:media'],
      requires,
      allowlistFile: { modules: ['notice-bar', 'product:forms'] },
    })
    assert.equal(boot.ok, false)
    if (boot.ok) return
    assert.equal(boot.detail, BOOT_MISMATCH_DETAIL)
  })

  it('pass: a site-settings off toggle is not a failed boot', () => {
    const boot = assessRegistryAllowlistBoot({
      compiledIds: ['notice-bar', 'product:forms', 'product:media'],
      fixedRequiredIds: ['product:media'],
      requires,
      allowlistFile: { modules: ['notice-bar', 'product:forms'] },
      moduleToggles: { 'product:forms': false, 'notice-bar': false },
    })
    assert.equal(boot.ok, true)
  })

  it('pass: this tree’s compiled registry matches starforge.modules.json', () => {
    const file = JSON.parse(
      readFileSync(path.join(process.cwd(), 'starforge.modules.json'), 'utf8'),
    ) as { modules?: string[] }
    const boot = assessRegistryAllowlistBoot({
      compiledIds: ALLOWLISTED_MODULE_IDS,
      fixedRequiredIds: FIXED_REQUIRED_MODULE_IDS,
      requires: MODULE_REQUIRES,
      allowlistFile: file,
      moduleToggles: { 'product:social': false, 'product:ads': false },
    })
    assert.equal(boot.ok, true)
  })

  it('fail: dropping an allowlist id from the file fails the boot check', () => {
    const file = JSON.parse(
      readFileSync(path.join(process.cwd(), 'starforge.modules.json'), 'utf8'),
    ) as { flavor?: string; presets?: Record<string, string[]>; modules?: string[] }
    const flavor = file.flavor || 'core'
    const preset = file.presets?.[flavor]
    assert.ok(preset && preset.length > 1)
    file.presets = { ...file.presets, [flavor]: preset.filter((id) => id !== 'notice-bar') }
    if (file.modules) file.modules = file.modules.filter((id) => id !== 'notice-bar')
    const boot = assessRegistryAllowlistBoot({
      compiledIds: ALLOWLISTED_MODULE_IDS,
      fixedRequiredIds: FIXED_REQUIRED_MODULE_IDS,
      requires: MODULE_REQUIRES,
      allowlistFile: file,
    })
    assert.equal(boot.ok, false)
  })
})

describe('install identity file', () => {
  it('pass: registry source and identity json parse the compiled ids', () => {
    const source = 'export const ALLOWLISTED_MODULE_IDS = ["b","a"] as const\n'
    assert.deepEqual(parseAllowlistedModuleIdsSource(source), ['a', 'b'])
    const identity = parseInstallIdentityJson('{"buildId":"build-1","modules":["b","a"]}\n')
    assert.deepEqual(identity, { buildId: 'build-1', modules: ['a', 'b'] })
  })

  it('fail: a blank build id or a non-array module list is not an identity', () => {
    assert.equal(parseInstallIdentityJson('{"buildId":"","modules":["a"]}'), null)
    assert.equal(parseInstallIdentityJson('{"buildId":"build-1","modules":"a"}'), null)
    assert.equal(parseAllowlistedModuleIdsSource('export const OTHER = [] as const\n'), null)
  })
})
