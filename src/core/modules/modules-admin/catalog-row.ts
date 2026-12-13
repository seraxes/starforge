/**
 * One installable module / particle row in `module-catalog.json` (M1).
 * Shared by the check result, row planner, and Settings → Modules UI.
 */

export type ModuleCatalogRow = {
  id: string
  kind: string
  label: string
  /** Manifest description. Missing on catalogs written before this field. */
  description?: string
  /** `@seraxes/module-*` when this id has a registryPackages row; else empty. */
  package: string
  /**
   * Package of the parent module when this particle has no registryPackages row
   * of its own (e.g. event-list → @seraxes/module-events).
   */
  parentPackage: string
  version: string
  /**
   * Semver range for the oldest `@seraxes/core` this pack version can run on
   * (for example `^1.4.0`). Absent on catalogs written before this field.
   * A missing range does not refuse Install or Update.
   */
  core?: string
  requires: string[]
  /** True exactly for ids in DEFAULT_PACK_MODULE_IDS. */
  locked: boolean
}
