/**
 * Write repo-root `module-catalog.json` from every module/particle manifest
 * plus host rows (`ALL_MODULE_MANIFESTS`), joined to `registryPackages`.
 *
 * Usage: npm run modules:catalog
 */

import { writeFileSync } from 'node:fs'
import path from 'node:path'

import { ALL_MODULE_MANIFESTS } from '../src/modules/manifest-index.ts'
import {
  ALLOWLIST_PATH,
  ROOT,
  normalizeRegistryPackages,
  readAllowlistFile,
} from './lib/module-allowlist.mts'
import { buildModuleCatalogRows } from './lib/module-catalog.mts'

const OUT_PATH = path.join(ROOT, 'module-catalog.json')

async function main(): Promise<void> {
  const file = await readAllowlistFile()
  const registry = normalizeRegistryPackages(file.registryPackages)
  const rows = buildModuleCatalogRows(ALL_MODULE_MANIFESTS, registry)
  writeFileSync(OUT_PATH, `${JSON.stringify(rows, null, 2)}\n`, 'utf8')
  console.log(
    `[modules:catalog] wrote ${rows.length} rows → ${path.relative(ROOT, OUT_PATH)} (from ${path.relative(ROOT, ALLOWLIST_PATH)})`,
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
