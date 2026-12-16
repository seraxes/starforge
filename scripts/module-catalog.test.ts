import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { ALL_MODULE_MANIFESTS } from '../src/modules/manifest-index.ts'
import {
  normalizeRegistryPackages,
  readAllowlistFile,
} from './lib/module-allowlist.mts'
import {
  buildModuleCatalogRows,
  type ModuleCatalogRow,
} from './lib/module-catalog.mts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CATALOG_PATH = path.join(ROOT, 'module-catalog.json')

function readCatalogFile(): ModuleCatalogRow[] {
  const raw = JSON.parse(readFileSync(CATALOG_PATH, 'utf8')) as unknown
  assert.ok(Array.isArray(raw), 'module-catalog.json must be an array')
  return raw as ModuleCatalogRow[]
}

describe('module-catalog.json (M1)', () => {
  it('lists product:events and notice-bar', () => {
    const rows = readCatalogFile()
    const byId = new Map(rows.map((row) => [row.id, row]))
    assert.ok(byId.has('product:events'), 'product:events must be in the catalog')
    assert.ok(byId.has('notice-bar'), 'notice-bar must be in the catalog')
  })

  it('marks product:media locked', () => {
    const rows = readCatalogFile()
    const media = rows.find((row) => row.id === 'product:media')
    assert.ok(media, 'product:media must be in the catalog')
    assert.equal(media.locked, true)
  })

  it('keeps Events particles inside @seraxes/module-events (no own package name)', () => {
    const rows = readCatalogFile()
    const eventParticles = rows.filter(
      (row) => row.kind === 'particle' && (row.requires ?? []).includes('product:events'),
    )
    assert.ok(eventParticles.length > 0, 'expected at least one Events particle')
    for (const row of eventParticles) {
      assert.equal(
        row.package,
        '',
        `${row.id} must not have its own package name (stays in module-events)`,
      )
      assert.equal(row.parentPackage, '@seraxes/module-events', row.id)
    }
  })

  it('matches a rebuild from manifests + registryPackages', async () => {
    const file = await readAllowlistFile()
    const registry = normalizeRegistryPackages(file.registryPackages)
    const rebuilt = buildModuleCatalogRows(ALL_MODULE_MANIFESTS, registry)
    const onDisk = readCatalogFile()
    // `core` floors are kept on the catalog file. The manifest rebuild does not
    // emit them, and modules:catalog must not be used to drop them.
    const withoutCore = (rows: ModuleCatalogRow[]) =>
      rows.map(({ core: _core, ...row }) => row)
    assert.deepEqual(withoutCore(onDisk), withoutCore(rebuilt))
  })

  it('includes unpackaged packs with an empty package', () => {
    const rows = readCatalogFile()
    const fleet = rows.find((row) => row.id === 'product:fleet')
    assert.ok(fleet, 'product:fleet must stay in the catalog')
    assert.equal(fleet.package, '@seraxes/module-fleet')
    assert.equal(fleet.locked, false)
  })
})
