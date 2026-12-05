/**
 * Pure Inspection template / item rules.
 * Store / actions call these; unit tests hit this module without a database.
 */

import {
  INSPECTION_ITEM_RESPONSES,
  type InspectionItemResponse,
} from './types'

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

function asOrder(raw: unknown, fallback = 0): number {
  const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim())
  if (!Number.isFinite(n)) return fallback
  return Math.floor(n)
}

const RESPONSE_SET = new Set<string>(INSPECTION_ITEM_RESPONSES)

/** Slugify a label or typed key into the stored catalog key. */
export function slugifyInspectionTemplateKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
}

export function isInspectionItemResponse(raw: unknown): raw is InspectionItemResponse {
  return RESPONSE_SET.has(asTrimmed(raw))
}

/**
 * Pack off writes nothing. Callers pass the live enabled flag
 * (or a false stub in tests) before any store write.
 */
export function planInspectionWrite(
  packEnabled: boolean,
): { ok: true } | { ok: false; reason: 'disabled'; wrote: false } {
  if (!packEnabled) return { ok: false, reason: 'disabled', wrote: false }
  return { ok: true }
}

export type TemplateFieldInput = {
  key?: unknown
  label?: unknown
  subjectKind?: unknown
  enabled?: unknown
}

export type TemplateFieldValues = {
  key: string
  label: string
  subjectKind: string
  enabled: boolean
}

/**
 * Template fields. Empty label / empty key / empty subject kind refused.
 * Duplicate key refused against takenKeys.
 */
export function validateTemplateFields(
  input: TemplateFieldInput,
  existing?: Partial<TemplateFieldValues>,
  takenKeys: readonly string[] = [],
): { ok: true; values: TemplateFieldValues } | { ok: false; error: string } {
  const label = asTrimmed(input.label !== undefined ? input.label : existing?.label)
  if (!label) return { ok: false, error: 'Template label is required.' }

  const keySource =
    input.key !== undefined ? asTrimmed(input.key) : asTrimmed(existing?.key)
  const key = slugifyInspectionTemplateKey(keySource)
  if (!key) return { ok: false, error: 'Template key is required.' }

  const ownKey = slugifyInspectionTemplateKey(asTrimmed(existing?.key))
  const taken = new Set(
    takenKeys.map((item) => slugifyInspectionTemplateKey(item)).filter(Boolean),
  )
  if (taken.has(key) && key !== ownKey) {
    return { ok: false, error: `Template key “${key}” is already in use.` }
  }

  const subjectKind = asTrimmed(
    input.subjectKind !== undefined ? input.subjectKind : existing?.subjectKind,
  )
  if (!subjectKind) return { ok: false, error: 'Subject kind is required.' }

  const enabled =
    input.enabled !== undefined ? asBool(input.enabled, true) : Boolean(existing?.enabled ?? true)

  return {
    ok: true,
    values: {
      key,
      label,
      subjectKind,
      enabled,
    },
  }
}

export type ItemFieldInput = {
  templateId?: unknown
  label?: unknown
  response?: unknown
  required?: unknown
  sortOrder?: unknown
}

export type ItemFieldValues = {
  templateId: string
  label: string
  response: InspectionItemResponse
  required: boolean
  sortOrder: number
}

/**
 * Item fields. Empty label refused. Response outside pass_fail / measure /
 * text / photo refused. Empty template id refused.
 */
export function validateItemFields(
  input: ItemFieldInput,
  existing?: Partial<ItemFieldValues>,
): { ok: true; values: ItemFieldValues } | { ok: false; error: string } {
  const templateId = asTrimmed(
    input.templateId !== undefined ? input.templateId : existing?.templateId,
  )
  if (!templateId) return { ok: false, error: 'Template id is required.' }

  const label = asTrimmed(input.label !== undefined ? input.label : existing?.label)
  if (!label) return { ok: false, error: 'Item label is required.' }

  const responseRaw =
    input.response !== undefined ? input.response : (existing?.response ?? 'pass_fail')
  if (!isInspectionItemResponse(responseRaw)) {
    return {
      ok: false,
      error: 'Response must be pass_fail, measure, text, or photo.',
    }
  }
  const response = asTrimmed(responseRaw) as InspectionItemResponse

  const required =
    input.required !== undefined
      ? asBool(input.required, true)
      : Boolean(existing?.required ?? true)

  const sortOrder =
    input.sortOrder !== undefined
      ? asOrder(input.sortOrder, existing?.sortOrder ?? 0)
      : (existing?.sortOrder ?? 0)

  return {
    ok: true,
    values: {
      templateId,
      label,
      response,
      required,
      sortOrder,
    },
  }
}

/**
 * Admin list keeps disabled templates. New-run pickers hide them.
 * Disabling keeps the row; it does not delete items.
 */
export function listTemplatesForAdmin<T extends { enabled: boolean }>(rows: readonly T[]): T[] {
  return [...rows]
}

export function listTemplatesForNewRuns<T extends { enabled: boolean }>(
  rows: readonly T[],
): T[] {
  return rows.filter((row) => row.enabled !== false)
}

/**
 * Delete is refused when any run uses the template (caller passes the count).
 * With a zero run count the plan removes the template and its items together.
 * The store must delete both in one transaction, or neither.
 */
export function planDeleteTemplate(input: {
  runCount: number
}):
  | { ok: true; removeTemplate: true; removeItems: true }
  | { ok: false; error: string; kept: true; removeItems: false } {
  const count = Number.isFinite(input.runCount)
    ? Math.max(0, Math.floor(input.runCount))
    : 0
  if (count > 0) {
    return {
      ok: false,
      kept: true,
      removeItems: false,
      error: 'This template has runs. Deactivate it instead of deleting.',
    }
  }
  return { ok: true, removeTemplate: true, removeItems: true }
}
