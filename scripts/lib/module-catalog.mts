/**
 * Build `module-catalog.json` rows for Settings → Modules (M1).
 * One row per module/particle manifest (including host rows).
 */

import type { StarforgeModuleManifest } from '../../src/core/modules/define-module.ts'
import type { ModuleCatalogRow } from '../../src/core/modules/modules-admin/catalog-row.ts'
import { DEFAULT_PACK_MODULE_IDS } from './pack-core-package.mts'
import type { RegistryPackageSpec } from './module-allowlist.mts'

export type { ModuleCatalogRow }

export function buildModuleCatalogRows(
  manifests: readonly StarforgeModuleManifest[],
  registryPackages: Readonly<Record<string, RegistryPackageSpec>>,
  lockedIds: readonly string[] = DEFAULT_PACK_MODULE_IDS,
): ModuleCatalogRow[] {
  const locked = new Set<string>(lockedIds)
  const rows: ModuleCatalogRow[] = manifests.map((manifest) => {
    const own = registryPackages[manifest.id]
    const packageName = own?.name ?? ''
    let parentPackage = ''
    if (!packageName && manifest.kind === 'particle') {
      for (const req of manifest.requires ?? []) {
        const parent = registryPackages[req]
        if (parent?.name) {
          parentPackage = parent.name
          break
        }
      }
    }

    let version = manifest.version
    if (own?.version) {
      version = own.version
    } else if (parentPackage) {
      for (const req of manifest.requires ?? []) {
        const parent = registryPackages[req]
        if (parent?.name === parentPackage && parent.version) {
          version = parent.version
          break
        }
      }
    }

    return {
      id: manifest.id,
      kind: manifest.kind,
      label: manifest.label,
      description: (manifest.description ?? '').trim(),
      package: packageName,
      parentPackage,
      version,
      requires: [...(manifest.requires ?? [])],
      locked: locked.has(manifest.id),
    }
  })

  return rows.sort((a, b) => a.id.localeCompare(b.id))
}
