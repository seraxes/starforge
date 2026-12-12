import {
  ALLOWLISTED_ATOM_META,
  ALLOWLISTED_PARTICLE_META,
  ALLOWLISTED_PRODUCT_PLATFORM_META,
  isModuleAllowlisted,
} from '@/generated/module-registry'

import type { FeatureFlags, ModuleToggleMap, SiteSettingsData } from './defaults'
import {
  MODULE_KIND_ORDER,
  REQUIRED_MODULE_IDS,
  isModuleToggleEnabled,
  type ModuleCatalogItem,
} from './module-toggles'

/**
 * @deprecated Hand-maintained duplicate removed in SF-141.
 * Prefer `ALLOWLISTED_PRODUCT_PLATFORM_META` from `@/generated/module-registry`
 * (derived from `defineStarforgeModule` manifests).
 */
export const PRODUCT_MODULE_CATALOG: ModuleCatalogItem[] = ALLOWLISTED_PRODUCT_PLATFORM_META

/**
 * Default-pack stubs that stay off while allowlisted until their slice ships.
 * Every other allowlisted id is on unless Site Settings stores an explicit false
 * — Settings → Modules Install replaced the hide switch ([2026-12-12-modules-install-enables](../../../docs/project-context/docs/decisions/2026-12-12-modules-install-enables.md)).
 */
export const ALLOWLIST_STUB_OFF_IDS = new Set<string>([
  'product:posts',
  'product:draft-preview',
])

/**
 * Installed catalog for Settings → Modules.
 * Fully derived from generated module-registry metadata (one catalog).
 * Only allowlisted (install/build) modules appear — runtime toggles apply on top.
 */
export function listInstalledModuleCatalog(): ModuleCatalogItem[] {
  const products = ALLOWLISTED_PRODUCT_PLATFORM_META.filter(
    (item) => item.required || isModuleAllowlisted(item.id),
  )

  const particles: ModuleCatalogItem[] = ALLOWLISTED_PARTICLE_META.filter((meta) =>
    isModuleAllowlisted(meta.id),
  ).map((meta) => ({
    id: meta.id,
    kind: 'particle' as const,
    label: meta.name,
    description: meta.description,
    required: meta.required || REQUIRED_MODULE_IDS.has(meta.id),
    defaultEnabled: meta.defaultEnabled,
    installed: true as const,
    ...(meta.featureFlag ? { featureFlag: meta.featureFlag } : {}),
    ...(meta.navViews?.length ? { navViews: meta.navViews } : {}),
  }))

  const atoms: ModuleCatalogItem[] = ALLOWLISTED_ATOM_META.map((meta) => ({
    id: meta.toggleId,
    kind: 'atom' as const,
    label: meta.label,
    description: meta.description,
    required: false,
    defaultEnabled: meta.defaultEnabled,
    installed: true as const,
  }))

  return [...products, ...particles, ...atoms].sort((a, b) => {
    const kindDelta = MODULE_KIND_ORDER[a.kind] - MODULE_KIND_ORDER[b.kind]
    if (kindDelta !== 0) return kindDelta
    return a.label.localeCompare(b.label)
  })
}

/** Resolve a catalog/product module id against site settings (defaults from catalog). */
export function isCatalogModuleEnabled(
  settings: SiteSettingsData,
  catalogId: string,
): boolean {
  const id = catalogId.trim()
  if (!id) return false
  if (REQUIRED_MODULE_IDS.has(id)) return true
  // Not in this install/build → treat as off (no deadweight toggle surface).
  if (!isModuleAllowlisted(id)) return false

  const item = listInstalledModuleCatalog().find((m) => m.id === id)
  if (item?.featureFlag) {
    const stored = settings.moduleToggles?.[id]
    if (typeof stored === 'boolean') return stored
    return Boolean(settings.features[item.featureFlag])
  }

  // Allowlisted ⇒ on unless an explicit false is stored. Stub packs stay off
  // until their slice sets defaultEnabled / a stored true.
  const defaultEnabled = !ALLOWLIST_STUB_OFF_IDS.has(id)
  return isModuleToggleEnabled(settings, id, {
    defaultEnabled,
    legacyModulesFlag: id === 'notice-bar',
  })
}

/**
 * Persist catalog defaults for newly allowlisted packs.
 * Missing row → write `true` so Install (allowlist) registers admin nav and
 * Navigation module options without a second hide switch. Stub packs
 * (`ALLOWLIST_STUB_OFF_IDS`) stay unset. Explicit `false` is preserved.
 */
export function mergeMissingCatalogModuleDefaults(
  toggles: ModuleToggleMap,
): { toggles: ModuleToggleMap; changed: boolean } {
  const next: ModuleToggleMap = { ...toggles }
  let changed = false
  for (const item of listInstalledModuleCatalog()) {
    if (typeof next[item.id] === 'boolean') continue
    if (ALLOWLIST_STUB_OFF_IDS.has(item.id)) continue
    next[item.id] = true
    changed = true
  }
  return { toggles: changed ? next : toggles, changed }
}

/**
 * Marker written after repairing Modules empty-ids wipes that stored
 * `enabled:false` for every catalog row (including Email Manager).
 * After this runs once, explicit Modules off stays off.
 */
export const CATALOG_DEFAULTS_REPAIR_MARKER = '__sf_catalog_defaults_v1'

/**
 * One-shot: force defaultEnabled/required platform+product packs back on.
 * Fixes sites where a Modules submit without `moduleToggleId` fields wiped
 * every pack to false — Email never appeared even with codegen + nav wiring.
 */
export function repairCatalogModuleDefaultsOnce(
  toggles: ModuleToggleMap,
): { toggles: ModuleToggleMap; changed: boolean } {
  if (toggles[CATALOG_DEFAULTS_REPAIR_MARKER] === true) {
    return { toggles, changed: false }
  }

  const next: ModuleToggleMap = { ...toggles }
  let changed = false
  for (const item of listInstalledModuleCatalog()) {
    if (item.kind !== 'platform' && item.kind !== 'product') continue
    if (!(item.required || item.defaultEnabled !== false)) continue
    if (next[item.id] !== true) {
      next[item.id] = true
      changed = true
    }
  }
  next[CATALOG_DEFAULTS_REPAIR_MARKER] = true
  return { toggles: next, changed: true }
}

/**
 * Catalog ids a Modules save would turn from on to off.
 * One click may disable one id. More than one means a stale form posted
 * every unchecked box — the caller must refuse and not write.
 */
export function moduleToggleOffIds(
  previous: Record<string, boolean>,
  requested: Record<string, boolean>,
): string[] {
  return Object.keys(requested)
    .filter((id) => previous[id] === true && requested[id] === false)
    .sort()
}

/** Sync FeatureFlags from product module toggles (and legacy extension master). */
export function featureFlagsFromModuleToggles(
  moduleToggles: Record<string, boolean>,
  catalog: ModuleCatalogItem[],
): FeatureFlags {
  const byFlag = (flag: keyof FeatureFlags, fallback: boolean): boolean => {
    const item = catalog.find((c) => c.featureFlag === flag)
    if (!item) return fallback
    if (typeof moduleToggles[item.id] === 'boolean') return moduleToggles[item.id]!
    return item.defaultEnabled
  }

  const anyExtensionOn = catalog.some(
    (item) => item.kind === 'particle' && !item.required && moduleToggles[item.id] === true,
  )

  return {
    registration: byFlag('registration', true),
    richEditor: byFlag('richEditor', true),
    posts: byFlag('posts', false),
    modules: anyExtensionOn,
    draftPreview: byFlag('draftPreview', false),
  }
}
