/**
 * Settings → Modules check unit tests (M2).
 * Injected download and result path — no live GitHub calls.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import type { ModuleCatalogRow } from './lib/module-catalog.mts'
import {
  DEFAULT_NPM_AUTH_FILE_PATH,
  modulesCatalogForPage,
  modulesCheckResultPath,
  emptyModulesCheckResult,
  STABLE_MODULE_CATALOG_URL,
  STABLE_PACKAGE_JSON_URL,
  mergeModulesCheckResult,
  parseModulesCheckResultJson,
  parseStableCatalogBody,
  parseStableCoreVersion,
  planModulesCheckArgv,
  planModulesCheckDailyArgv,
  planModulesCheckNowArgv,
  readLocalModulesCheckFiles,
  runModulesCheck,
  type ModulesCheckResult,
} from './lib/modules-check.mts'

function sampleCatalog(label: string): ModuleCatalogRow[] {
  return [
    {
      id: 'product:events',
      kind: 'product',
      label,
      package: '@seraxes/module-events',
      parentPackage: '',
      version: '1.0.0',
      requires: ['product:forms'],
      locked: false,
    },
  ]
}

function sampleResult(
  overrides: Partial<ModulesCheckResult> = {},
): ModulesCheckResult {
  return {
    catalog: sampleCatalog('previous'),
    coreVersion: '0.1.10',
    checkedAt: '2026-01-01T00:00:00.000Z',
    error: null,
    source: 'stable',
    ...overrides,
  }
}

describe('modules-check argv (Check now === daily)', () => {
  it('fails if the Check now argv and the planned daily argv differ', () => {
    const opts = {
      nodePath: '/usr/bin/node',
      workingDirectory: '/var/www/starforge',
    }
    const now = planModulesCheckNowArgv(opts)
    const daily = planModulesCheckDailyArgv(opts)
    const shared = planModulesCheckArgv(opts)

    assert.deepEqual(
      now.argv,
      daily.argv,
      'Check now and the daily timer must share the same argv',
    )
    assert.deepEqual(now.argv, shared.argv)
    assert.deepEqual(daily.argv, shared.argv)
    assert.equal(now.changesAllowlist, false)
    assert.equal(now.runsModulesSync, false)
    assert.equal(now.downloadsCorePackage, false)
    assert.equal(now.restartsService, false)
    assert.equal(daily.runsModulesSync, false)
    assert.ok(now.argv.includes('scripts/modules-check.mts') || now.argv.some((a) => a.endsWith('modules-check.mts')))
  })
})

describe('modules-check failed download keeps previous catalog', () => {
  it('fail: a failed download keeps the previous catalog and core version and records the error', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-modules-check-'))
    const resultPath = path.join(root, 'modules-check-result.json')
    try {
      const previous = sampleResult()
      writeFileSync(resultPath, `${JSON.stringify(previous, null, 2)}\n`, 'utf8')

      const fixedNow = new Date('2026-12-07T12:00:00.000Z')
      const result = await runModulesCheck({
        resultPath,
        token: null,
        now: () => fixedNow,
        readPrevious: (p) => parseModulesCheckResultJson(readFileSync(p, 'utf8')),
        writeResult: (p, next) => {
          writeFileSync(p, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
        },
        fetchStable: async () => ({
          ok: false,
          error: 'injected download failure',
        }),
      })

      assert.equal(result.error, 'injected download failure')
      assert.equal(result.checkedAt, fixedNow.toISOString())
      assert.deepEqual(result.catalog, previous.catalog)
      assert.equal(result.coreVersion, previous.coreVersion)
      assert.notEqual(result.source, 'stable')
      assert.equal(result.source, null)

      const onDisk = parseModulesCheckResultJson(readFileSync(resultPath, 'utf8'))
      assert.ok(onDisk)
      assert.deepEqual(onDisk.catalog, previous.catalog)
      assert.equal(onDisk.coreVersion, '0.1.10')
      assert.equal(onDisk.error, 'injected download failure')
      assert.equal(onDisk.source, null)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('modules-check does not treat local catalog as success by default', () => {
  it('fail: local module-catalog.json without ALLOW_LOCAL keeps previous and exits 1', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-modules-check-noallow-'))
    const resultPath = path.join(root, 'modules-check-result.json')
    const localCatalog = sampleCatalog('local')
    const previous = sampleResult({
      catalog: sampleCatalog('previous'),
      coreVersion: '0.1.10',
      source: 'stable',
    })
    const prevAllow = process.env.STARFORGE_MODULES_CHECK_ALLOW_LOCAL
    try {
      delete process.env.STARFORGE_MODULES_CHECK_ALLOW_LOCAL

      writeFileSync(resultPath, `${JSON.stringify(previous, null, 2)}\n`, 'utf8')
      writeFileSync(
        path.join(root, 'module-catalog.json'),
        `${JSON.stringify(localCatalog, null, 2)}\n`,
        'utf8',
      )
      writeFileSync(
        path.join(root, 'package.json'),
        `${JSON.stringify({ name: 'starforge', version: '0.1.18' }, null, 2)}\n`,
        'utf8',
      )

      // Default check: no readLocalFallback (CLI only wires it when env=1).
      const allowLocal =
        String(process.env.STARFORGE_MODULES_CHECK_ALLOW_LOCAL ?? '').trim() === '1'
      assert.equal(allowLocal, false)

      const result = await runModulesCheck({
        resultPath,
        token: null,
        now: () => new Date('2026-12-08T12:00:00.000Z'),
        readPrevious: (p) => parseModulesCheckResultJson(readFileSync(p, 'utf8')),
        writeResult: (p, next) => {
          writeFileSync(p, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
        },
        fetchStable: async () => ({
          ok: false,
          error: 'injected download failure',
        }),
        ...(allowLocal
          ? {
              readLocalFallback: () =>
                readLocalModulesCheckFiles(root, (filePath) => {
                  try {
                    return readFileSync(filePath, 'utf8')
                  } catch {
                    return null
                  }
                }),
            }
          : {}),
      })

      assert.equal(result.error, 'injected download failure')
      assert.deepEqual(result.catalog, previous.catalog)
      assert.equal(result.coreVersion, previous.coreVersion)
      assert.notEqual(result.source, 'stable')
      assert.equal(result.source, null)
      const exitCode = result.error ? 1 : 0
      assert.equal(exitCode, 1)

      const onDisk = parseModulesCheckResultJson(readFileSync(resultPath, 'utf8'))
      assert.ok(onDisk)
      assert.equal(onDisk.error, 'injected download failure')
      assert.equal(onDisk.coreVersion, '0.1.10')
      assert.notEqual(onDisk.source, 'stable')
    } finally {
      if (prevAllow === undefined) {
        delete process.env.STARFORGE_MODULES_CHECK_ALLOW_LOCAL
      } else {
        process.env.STARFORGE_MODULES_CHECK_ALLOW_LOCAL = prevAllow
      }
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('modules-check local checkout fallback', () => {
  it('pass: STARFORGE_MODULES_CHECK_ALLOW_LOCAL=1 stores source local', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-modules-check-local-'))
    const resultPath = path.join(root, 'modules-check-result.json')
    const localCatalog = sampleCatalog('local')
    try {
      writeFileSync(
        path.join(root, 'module-catalog.json'),
        `${JSON.stringify(localCatalog, null, 2)}\n`,
        'utf8',
      )
      writeFileSync(
        path.join(root, 'package.json'),
        `${JSON.stringify({ name: 'starforge', version: '0.1.18' }, null, 2)}\n`,
        'utf8',
      )

      const fixedNow = new Date('2026-12-07T16:00:00.000Z')
      const result = await runModulesCheck({
        resultPath,
        token: null,
        now: () => fixedNow,
        readPrevious: () => null,
        writeResult: (p, next) => {
          writeFileSync(p, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
        },
        fetchStable: async () => ({
          ok: false,
          error: 'injected download failure',
        }),
        readLocalFallback: () =>
          readLocalModulesCheckFiles(root, (filePath) => {
            try {
              return readFileSync(filePath, 'utf8')
            } catch {
              return null
            }
          }),
      })

      assert.equal(result.error, null)
      assert.equal(result.source, 'local')
      assert.equal(result.coreVersion, '0.1.18')
      assert.deepEqual(result.catalog, localCatalog)
      assert.equal(result.checkedAt, fixedNow.toISOString())

      const onDisk = parseModulesCheckResultJson(readFileSync(resultPath, 'utf8'))
      assert.ok(onDisk)
      assert.equal(onDisk.source, 'local')
      assert.equal(onDisk.error, null)
      assert.equal(onDisk.coreVersion, '0.1.18')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: local fallback missing files keeps the download error', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-modules-check-nolocal-'))
    const resultPath = path.join(root, 'modules-check-result.json')
    try {
      const previous = sampleResult()
      writeFileSync(resultPath, `${JSON.stringify(previous, null, 2)}\n`, 'utf8')

      const result = await runModulesCheck({
        resultPath,
        token: null,
        now: () => new Date('2026-12-07T16:30:00.000Z'),
        readPrevious: (p) => parseModulesCheckResultJson(readFileSync(p, 'utf8')),
        writeResult: (p, next) => {
          writeFileSync(p, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
        },
        fetchStable: async () => ({
          ok: false,
          error: 'injected download failure',
        }),
        readLocalFallback: () =>
          readLocalModulesCheckFiles(root, () => null),
      })

      assert.equal(result.error, 'injected download failure')
      assert.deepEqual(result.catalog, previous.catalog)
      assert.equal(result.coreVersion, previous.coreVersion)
      assert.equal(result.source, null)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('modules-check successful download stores time and core version', () => {
  it('pass: a successful download stores source stable, catalog, time, and core 0.2.0', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-modules-check-ok-'))
    const resultPath = path.join(root, 'modules-check-result.json')
    try {
      const fixedNow = new Date('2026-12-07T15:30:00.000Z')
      const nextCatalog = sampleCatalog('stable')
      let sawToken: string | null | undefined

      const result = await runModulesCheck({
        resultPath,
        token: 'test-token-not-for-github',
        now: () => fixedNow,
        readPrevious: () => null,
        writeResult: (p, next) => {
          writeFileSync(p, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
        },
        fetchStable: async (input) => {
          sawToken = input.token
          assert.equal(input.catalogUrl, STABLE_MODULE_CATALOG_URL)
          assert.equal(input.packageJsonUrl, STABLE_PACKAGE_JSON_URL)
          return {
            ok: true,
            catalog: nextCatalog,
            coreVersion: '0.2.0',
          }
        },
      })

      assert.equal(sawToken, 'test-token-not-for-github')
      assert.equal(result.error, null)
      assert.equal(result.source, 'stable')
      assert.equal(result.checkedAt, fixedNow.toISOString())
      assert.equal(result.coreVersion, '0.2.0')
      assert.deepEqual(result.catalog, nextCatalog)

      const onDisk = parseModulesCheckResultJson(readFileSync(resultPath, 'utf8'))
      assert.ok(onDisk)
      assert.equal(onDisk.coreVersion, '0.2.0')
      assert.equal(onDisk.checkedAt, fixedNow.toISOString())
      assert.equal(onDisk.error, null)
      assert.equal(onDisk.source, 'stable')
      assert.deepEqual(onDisk.catalog, nextCatalog)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('modules-check parsers and merge helpers', () => {
  it('pass: stable catalog body must stay an array', () => {
    const rows = parseStableCatalogBody(JSON.stringify(sampleCatalog('x')))
    assert.equal(rows.length, 1)
    assert.throws(() => parseStableCatalogBody('{"id":"nope"}'), /array/i)
  })

  it('pass: particle with empty package and valid parentPackage still parses', () => {
    const rows = parseStableCatalogBody(
      JSON.stringify([
        {
          id: 'event-list',
          kind: 'particle',
          label: 'Event list',
          package: '',
          parentPackage: '@seraxes/module-events',
          version: '1.2.3',
          requires: ['product:events'],
          locked: false,
        },
      ]),
    )
    assert.equal(rows.length, 1)
    assert.equal(rows[0]?.package, '')
    assert.equal(rows[0]?.parentPackage, '@seraxes/module-events')
  })

  it('fail: parseStableCatalogBody throws on @evil/x or version latest', () => {
    assert.throws(
      () =>
        parseStableCatalogBody(
          JSON.stringify([
            {
              id: 'evil-pack',
              kind: 'product',
              label: 'Evil',
              package: '@evil/x',
              parentPackage: '',
              version: '1.0.0',
              requires: [],
              locked: false,
            },
          ]),
        ),
      /@evil\/x|package name/i,
    )
    assert.throws(
      () =>
        parseStableCatalogBody(
          JSON.stringify([
            {
              id: 'product:events',
              kind: 'product',
              label: 'Events',
              package: '@seraxes/module-events',
              parentPackage: '',
              version: 'latest',
              requires: [],
              locked: false,
            },
          ]),
        ),
      /latest|exact pin|version/i,
    )
  })

  it('pass: stable package.json version is the core version on that commit', () => {
    assert.equal(
      parseStableCoreVersion(JSON.stringify({ name: 'starforge', version: '0.2.0' })),
      '0.2.0',
    )
    assert.throws(() => parseStableCoreVersion('{}'), /version/i)
  })

  it('pass: merge on failure keeps previous catalog and core version', () => {
    const previous = sampleResult()
    const merged = mergeModulesCheckResult({
      previous,
      fetch: { ok: false, error: 'down' },
      checkedAt: '2026-12-07T18:00:00.000Z',
    })
    assert.deepEqual(merged.catalog, previous.catalog)
    assert.equal(merged.coreVersion, previous.coreVersion)
    assert.equal(merged.error, 'down')
    assert.equal(merged.checkedAt, '2026-12-07T18:00:00.000Z')
    assert.equal(merged.source, null)
  })

  it('pass: parse accepts a missing source as null', () => {
    const body = JSON.stringify({
      catalog: sampleCatalog('old'),
      coreVersion: '0.1.0',
      checkedAt: '2026-01-01T00:00:00.000Z',
      error: null,
    })
    const parsed = parseModulesCheckResultJson(body)
    assert.ok(parsed)
    assert.equal(parsed.source, null)
  })

  it('pass: an empty check uses the shipped catalog so the list is not blank', () => {
    const empty = emptyModulesCheckResult('1970-01-01T00:00:00.000Z')
    empty.error = 'still failed'
    const shipped = [
      {
        id: 'product:events',
        kind: 'product',
        label: 'Events',
        description: 'Tickets and registration.',
        package: '@seraxes/module-events',
        parentPackage: '',
        version: '0.1.0',
        requires: [],
        locked: false,
      },
    ]
    const page = modulesCatalogForPage(empty, shipped)
    assert.equal(page.catalog.length, 1)
    assert.equal(page.catalog[0]?.id, 'product:events')
    assert.equal(page.catalog[0]?.description, 'Tickets and registration.')
    assert.equal(page.error, 'still failed')
    assert.equal(page.source, null)
    assert.notEqual(page.source, 'stable')
  })

  it('pass: an empty stable package adopts the shipped package, parent, and core floor', () => {
    const check: ModulesCheckResult = {
      catalog: [
        {
          id: 'product:fleet',
          kind: 'product',
          label: 'Fleet',
          description: '',
          package: '',
          parentPackage: '',
          version: '0.3.0',
          requires: ['product:media'],
          locked: false,
        },
        {
          id: 'product:events',
          kind: 'product',
          label: 'Events',
          package: '@seraxes/module-events',
          parentPackage: '',
          version: '1.0.0',
          requires: [],
          locked: false,
        },
        {
          id: 'product:forms',
          kind: 'product',
          label: 'Forms',
          package: '',
          parentPackage: '',
          version: '0.1.0',
          requires: [],
          locked: true,
        },
        {
          id: 'event-list',
          kind: 'particle',
          label: 'Event list',
          package: '',
          parentPackage: '',
          version: '1.0.0',
          requires: ['product:events'],
          locked: false,
        },
        {
          id: 'product:inspection',
          kind: 'product',
          label: 'Inspection',
          package: '',
          parentPackage: '',
          version: '0.1.0',
          requires: [],
          locked: false,
        },
      ],
      coreVersion: '0.1.61',
      checkedAt: '2026-12-16T12:00:00.000Z',
      error: null,
      source: 'stable',
    }
    const shipped: ModuleCatalogRow[] = [
      {
        id: 'product:fleet',
        kind: 'product',
        label: 'Fleet',
        description: 'Stations and vehicles.',
        package: '@seraxes/module-fleet',
        parentPackage: '',
        version: '0.9.0',
        core: '^0.1.61',
        requires: ['product:media'],
        locked: false,
      },
      {
        id: 'product:events',
        kind: 'product',
        label: 'Events',
        package: '@seraxes/module-events-other',
        parentPackage: '',
        version: '9.0.0',
        requires: [],
        locked: false,
      },
      {
        id: 'product:forms',
        kind: 'product',
        label: 'Forms',
        package: '@seraxes/module-forms',
        parentPackage: '',
        version: '0.1.0',
        requires: [],
        locked: false,
      },
      {
        id: 'event-list',
        kind: 'particle',
        label: 'Event list',
        package: '',
        parentPackage: '@seraxes/module-events',
        version: '1.0.0',
        requires: ['product:events'],
        locked: false,
      },
      {
        id: 'product:support',
        kind: 'product',
        label: 'Support',
        package: '@seraxes/module-support',
        parentPackage: '',
        version: '0.6.0',
        requires: [],
        locked: true,
      },
      {
        id: 'product:inspection',
        kind: 'product',
        label: 'Inspection',
        package: '@seraxes/module-inspection',
        parentPackage: '',
        version: '0.1.0',
        requires: [],
        locked: true,
      },
    ]
    const page = modulesCatalogForPage(check, shipped)
    const fleet = page.catalog.find((row) => row.id === 'product:fleet')
    assert.ok(fleet)
    assert.equal(fleet.package, '@seraxes/module-fleet')
    assert.equal(fleet.parentPackage, '')
    assert.equal(fleet.version, '0.3.0')
    assert.equal(fleet.core, '^0.1.61')
    assert.equal(fleet.description, 'Stations and vehicles.')
    assert.equal(fleet.requires[0], 'product:media')

    const events = page.catalog.find((row) => row.id === 'product:events')
    assert.equal(events?.package, '@seraxes/module-events')
    assert.equal(events?.version, '1.0.0')

    const forms = page.catalog.find((row) => row.id === 'product:forms')
    assert.equal(forms?.package, '')
    assert.equal(forms?.locked, true)

    const list = page.catalog.find((row) => row.id === 'event-list')
    assert.equal(list?.package, '')
    assert.equal(list?.parentPackage, '@seraxes/module-events')

    const inspection = page.catalog.find((row) => row.id === 'product:inspection')
    assert.equal(inspection?.package, '')
    assert.equal(inspection?.locked, false)

    assert.equal(
      page.catalog.find((row) => row.id === 'product:support'),
      undefined,
    )
    assert.equal(page.source, 'stable')
    assert.equal(page.coreVersion, '0.1.61')
    assert.equal(page.error, null)
  })

  it('pass: result path is inside the install tree and the npm token stays in /etc', () => {
    assert.equal(
      modulesCheckResultPath('/var/www/starforge'),
      path.join('/var/www/starforge', '.starforge', 'modules-check-result.json'),
    )
    assert.equal(DEFAULT_NPM_AUTH_FILE_PATH, '/etc/starforge/npm-token')
  })
})
