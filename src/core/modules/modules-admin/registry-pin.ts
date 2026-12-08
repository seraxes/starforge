/**
 * Exact npm pins that Install / Update may record on the allowlist.
 * Same patterns as installer `PINNED_*` in scripts/lib/install-unpack.mts.
 */

export const REGISTRY_PACKAGE_NAME = /^@seraxes\/module-[a-z0-9-]+$/
export const REGISTRY_PINNED_VERSION =
  /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/

/** Ships inside `@seraxes/core` — never `npm view` for apply. */
export const CONSENT_REGISTRY_PACKAGE = '@seraxes/module-consent'

export function isRegistryPackageName(name: string): boolean {
  return REGISTRY_PACKAGE_NAME.test(name.trim())
}

export function isRegistryPinnedVersion(version: string): boolean {
  return REGISTRY_PINNED_VERSION.test(version.trim())
}

/**
 * Validate a catalog row’s recordable package + version.
 * Empty `package` uses `parentPackage` when present. Empty both is fine
 * (unpackaged / Core-embedded id). Version must always be an exact pin.
 */
export function catalogRowRegistryPinError(row: {
  package?: unknown
  parentPackage?: unknown
  version?: unknown
}): string | null {
  const pkg =
    typeof row.package === 'string' ? row.package.trim() : ''
  const parent =
    typeof row.parentPackage === 'string' ? row.parentPackage.trim() : ''
  const version =
    typeof row.version === 'string' ? row.version.trim() : ''

  if (pkg) {
    if (!isRegistryPackageName(pkg)) {
      return `Refusing catalog package name ${pkg}`
    }
  } else if (parent) {
    if (!isRegistryPackageName(parent)) {
      return `Refusing catalog parentPackage ${parent}`
    }
  }

  if (!isRegistryPinnedVersion(version)) {
    return `Refusing catalog version ${version || '(empty)'} (exact pin required)`
  }
  return null
}
