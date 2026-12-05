/**
 * Pure Resources type-catalog rules.
 * Store / actions call these; unit tests hit this module without a database.
 */

export const RESOURCE_TRACKING = ['individual', 'counted'] as const

export type ResourceTracking = (typeof RESOURCE_TRACKING)[number]

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function asBool(raw: unknown, fallback = true): boolean {
  if (typeof raw === 'boolean') return raw
  if (raw == null || raw === '') return fallback
  const s = String(raw).trim().toLowerCase()
  if (s === '1' || s === 'true' || s === 'on' || s === 'yes') return true
  if (s === '0' || s === 'false' || s === 'off' || s === 'no') return false
  return fallback
}

const TRACKING_SET = new Set<string>(RESOURCE_TRACKING)

/** Slugify a label or typed key into the stored catalog key. */
export function slugifyResourceTypeKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
}

export function isResourceTracking(raw: unknown): raw is ResourceTracking {
  return TRACKING_SET.has(asTrimmed(raw))
}

/** Parse size-option labels. Empty / whitespace entries dropped. */
export function parseSizeOptions(raw: unknown): string[] {
  if (raw == null || raw === '') return []
  if (Array.isArray(raw)) {
    return raw.map((item) => asTrimmed(item)).filter(Boolean)
  }
  if (typeof raw === 'string') {
    return raw
      .split(/[\n,]/)
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return []
}

export type TypeFieldInput = {
  key?: unknown
  label?: unknown
  tracking?: unknown
  enabled?: unknown
  handoverDocumentRequired?: unknown
  sizeOptions?: unknown
}

export type TypeFieldValues = {
  key: string
  label: string
  tracking: ResourceTracking
  enabled: boolean
  handoverDocumentRequired: boolean
  sizeOptions: string[]
}

/**
 * Catalog fields. Empty label / empty key / duplicate key refused.
 * Tracking outside individual | counted refused.
 * Individual types always store an empty size-options list.
 */
export function validateTypeFields(
  input: TypeFieldInput,
  existing?: Partial<TypeFieldValues>,
  takenKeys: readonly string[] = [],
): { ok: true; values: TypeFieldValues } | { ok: false; error: string } {
  const label = asTrimmed(input.label !== undefined ? input.label : existing?.label)
  if (!label) return { ok: false, error: 'Type label is required.' }

  const keySource =
    input.key !== undefined ? asTrimmed(input.key) : asTrimmed(existing?.key)
  const key = slugifyResourceTypeKey(keySource)
  if (!key) return { ok: false, error: 'Type key is required.' }

  const ownKey = slugifyResourceTypeKey(asTrimmed(existing?.key))
  const taken = new Set(takenKeys.map((item) => slugifyResourceTypeKey(item)).filter(Boolean))
  if (taken.has(key) && key !== ownKey) {
    return { ok: false, error: `Type key “${key}” is already in use.` }
  }

  const trackingRaw =
    input.tracking !== undefined ? input.tracking : (existing?.tracking ?? 'individual')
  if (!isResourceTracking(trackingRaw)) {
    return { ok: false, error: 'Tracking must be individual or counted.' }
  }
  const tracking = asTrimmed(trackingRaw) as ResourceTracking

  const enabled =
    input.enabled !== undefined ? asBool(input.enabled, true) : Boolean(existing?.enabled ?? true)

  const handoverDocumentRequired =
    input.handoverDocumentRequired !== undefined
      ? asBool(input.handoverDocumentRequired, false)
      : Boolean(existing?.handoverDocumentRequired ?? false)

  const sizeSource =
    input.sizeOptions !== undefined
      ? input.sizeOptions
      : (existing?.sizeOptions ?? [])
  const sizeOptions = tracking === 'counted' ? parseSizeOptions(sizeSource) : []

  return {
    ok: true,
    values: {
      key,
      label,
      tracking,
      enabled,
      handoverDocumentRequired,
      sizeOptions,
    },
  }
}

/**
 * Delete removes the type only when no item uses it.
 * The store passes the real count from sf_resources_items.
 */
export function planDeleteType(input: {
  itemCount: number
}): { ok: true } | { ok: false; error: string; kept: true } {
  const count = Number.isFinite(input.itemCount)
    ? Math.max(0, Math.floor(input.itemCount))
    : 0
  if (count > 0) {
    return {
      ok: false,
      kept: true,
      error: 'This type has items. Deactivate it instead of deleting.',
    }
  }
  return { ok: true }
}
