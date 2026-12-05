/**
 * Pure Resources depot-key catalog rules.
 * Fleet owns stations when it is on — this table is the fallback list only.
 */

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

/** Slugify a label or typed key into the stored depot key. */
export function slugifyResourceDepotKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
}

export type DepotFieldInput = {
  key?: unknown
  label?: unknown
}

export type DepotFieldValues = {
  key: string
  label: string
}

/**
 * Depot key fields. Empty label / empty key / duplicate key refused.
 * Do not copy Fleet station columns into this table.
 */
export function validateDepotFields(
  input: DepotFieldInput,
  existing?: Partial<DepotFieldValues>,
  takenKeys: readonly string[] = [],
): { ok: true; values: DepotFieldValues } | { ok: false; error: string } {
  const label = asTrimmed(input.label !== undefined ? input.label : existing?.label)
  if (!label) return { ok: false, error: 'Depot label is required.' }

  const keySource =
    input.key !== undefined ? asTrimmed(input.key) : asTrimmed(existing?.key)
  const key = slugifyResourceDepotKey(keySource || label)
  if (!key) return { ok: false, error: 'Depot key is required.' }

  const ownKey = slugifyResourceDepotKey(asTrimmed(existing?.key))
  const taken = new Set(takenKeys.map((item) => slugifyResourceDepotKey(item)).filter(Boolean))
  if (taken.has(key) && key !== ownKey) {
    return { ok: false, error: `Depot key “${key}” is already in use.` }
  }

  return { ok: true, values: { key, label } }
}
