/**
 * Pure Inspection run start / finish rules (I3).
 * Store / actions call these; unit tests hit this module without a database.
 *
 * A fail result does not call another pack. A ticket id, when the caller
 * passes one, is stored as text — Inspection never opens the ticket.
 */

import { planInspectionWrite } from './template-rules'
import {
  INSPECTION_PASS_FAIL_VALUES,
  type InspectionItemResponse,
  type InspectionPassFailValue,
  type InspectionRunResult,
} from './types'

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

const PASS_FAIL_SET = new Set<string>(INSPECTION_PASS_FAIL_VALUES)

function isPassFailValue(raw: string): raw is InspectionPassFailValue {
  return PASS_FAIL_SET.has(raw)
}

/** Normalize Media ids the caller already has. Inspection does not upload. */
export function normalizeMediaIds(raw: unknown): string[] {
  if (raw == null || raw === '') return []
  let list: unknown[] = []
  if (Array.isArray(raw)) {
    list = raw
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return []
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown
        if (Array.isArray(parsed)) list = parsed
        else list = [trimmed]
      } catch {
        list = trimmed.split(/[\s,]+/)
      }
    } else {
      list = trimmed.split(/[\s,]+/)
    }
  } else {
    return []
  }
  const out: string[] = []
  const seen = new Set<string>()
  for (const entry of list) {
    const id = asTrimmed(entry)
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

export type StartTemplateLookup = {
  key: string
  subjectKind: string
  enabled: boolean
} | null

export type StartRunPlan = {
  templateKey: string
  subjectKind: string
  subjectId: string
  /** Snapshot copied at start. */
  subjectLabel: string
  inspectorUserId: string
  result: 'incomplete'
}

export type StartRunRefuse = {
  ok: false
  error: string
  wrote: false
  reason?: 'disabled' | 'rate_limited'
}

/**
 * Plan a new run. Pack off or a refused rate limit writes nothing.
 * Missing / disabled template, empty subject id or label refused.
 * One open (incomplete) run per template key + subject; a finished run
 * does not block a new one.
 */
export function planStartRun(input: {
  packEnabled: boolean
  rateLimitOk: boolean
  template: StartTemplateLookup
  subjectId: unknown
  subjectLabel: unknown
  inspectorUserId: unknown
  hasOpenRun: boolean
}): { ok: true; run: StartRunPlan } | StartRunRefuse {
  const writeGate = planInspectionWrite(input.packEnabled)
  if (!writeGate.ok) {
    return { ok: false, error: 'Inspection is disabled.', wrote: false, reason: 'disabled' }
  }
  if (!input.rateLimitOk) {
    return {
      ok: false,
      error: 'Too many requests. Try again later.',
      wrote: false,
      reason: 'rate_limited',
    }
  }

  if (!input.template) {
    return { ok: false, error: 'Template not found.', wrote: false }
  }
  if (!input.template.enabled) {
    return { ok: false, error: 'This template is disabled.', wrote: false }
  }

  const templateKey = asTrimmed(input.template.key)
  if (!templateKey) {
    return { ok: false, error: 'Template not found.', wrote: false }
  }
  const subjectKind = asTrimmed(input.template.subjectKind)
  if (!subjectKind) {
    return { ok: false, error: 'Subject kind is required.', wrote: false }
  }

  const subjectId = asTrimmed(input.subjectId)
  if (!subjectId) {
    return { ok: false, error: 'Subject id is required.', wrote: false }
  }
  const subjectLabel = asTrimmed(input.subjectLabel)
  if (!subjectLabel) {
    return { ok: false, error: 'Subject label is required.', wrote: false }
  }

  const inspectorUserId = asTrimmed(input.inspectorUserId)
  if (!inspectorUserId) {
    return { ok: false, error: 'Inspector is required.', wrote: false }
  }

  if (input.hasOpenRun) {
    return {
      ok: false,
      error: 'An open run already exists for this template and subject.',
      wrote: false,
    }
  }

  return {
    ok: true,
    run: {
      templateKey,
      subjectKind,
      subjectId,
      subjectLabel,
      inspectorUserId,
      result: 'incomplete',
    },
  }
}

export type FinishItemLookup = {
  id: string
  label: string
  response: InspectionItemResponse
  required: boolean
}

export type FinishResultInput = {
  itemId?: unknown
  value?: unknown
  mediaIds?: unknown
  ticketId?: unknown
}

export type FinishResultPlan = {
  itemId: string
  value: string
  mediaIds: string[]
  ticketId: string
}

export type FinishRunPlan = {
  result: Exclude<InspectionRunResult, 'incomplete'>
  itemResults: FinishResultPlan[]
}

export type FinishRunRefuse = {
  ok: false
  error: string
  wrote: false
  reason?: 'disabled' | 'rate_limited'
}

function parseOneResult(
  item: FinishItemLookup,
  raw: FinishResultInput | undefined,
): { ok: true; plan: FinishResultPlan } | { ok: false; error: string } {
  const valueRaw = raw?.value
  const mediaIds = normalizeMediaIds(raw?.mediaIds)
  const ticketId = asTrimmed(raw?.ticketId)

  if (item.response === 'pass_fail') {
    const value = asTrimmed(valueRaw).toLowerCase()
    if (!value) {
      if (item.required) {
        return { ok: false, error: `“${item.label || item.id}” is required.` }
      }
      return {
        ok: true,
        plan: { itemId: item.id, value: '', mediaIds: [], ticketId },
      }
    }
    if (!isPassFailValue(value)) {
      return {
        ok: false,
        error: `“${item.label || item.id}” must be pass, fail, or na.`,
      }
    }
    return {
      ok: true,
      plan: { itemId: item.id, value, mediaIds: [], ticketId },
    }
  }

  if (item.response === 'photo') {
    if (item.required && mediaIds.length === 0) {
      return { ok: false, error: `“${item.label || item.id}” is required.` }
    }
    return {
      ok: true,
      plan: {
        itemId: item.id,
        value: '',
        mediaIds,
        ticketId,
      },
    }
  }

  // measure | text
  const value = asTrimmed(valueRaw)
  if (item.required && !value) {
    return { ok: false, error: `“${item.label || item.id}” is required.` }
  }
  return {
    ok: true,
    plan: { itemId: item.id, value, mediaIds: [], ticketId },
  }
}

/**
 * Plan finish. Pack off or a refused rate limit writes nothing.
 * Refused while a required item has no value.
 * pass_fail accepts pass / fail / na. measure and text are trimmed strings.
 * photo stores Media ids the caller already has.
 * Run result is fail when any pass_fail value is fail; otherwise pass.
 * A fail does not call another pack. ticket_id is stored as text only.
 */
export function planFinishRun(input: {
  packEnabled: boolean
  rateLimitOk: boolean
  run: { id: string; result: string } | null
  items: readonly FinishItemLookup[]
  results: readonly FinishResultInput[]
}): { ok: true; plan: FinishRunPlan } | FinishRunRefuse {
  const writeGate = planInspectionWrite(input.packEnabled)
  if (!writeGate.ok) {
    return { ok: false, error: 'Inspection is disabled.', wrote: false, reason: 'disabled' }
  }
  if (!input.rateLimitOk) {
    return {
      ok: false,
      error: 'Too many requests. Try again later.',
      wrote: false,
      reason: 'rate_limited',
    }
  }

  if (!input.run) {
    return { ok: false, error: 'Run not found.', wrote: false }
  }
  if (asTrimmed(input.run.result) !== 'incomplete') {
    return { ok: false, error: 'This run is already finished.', wrote: false }
  }

  const byItem = new Map<string, FinishResultInput>()
  for (const row of input.results) {
    const itemId = asTrimmed(row.itemId)
    if (!itemId) continue
    byItem.set(itemId, row)
  }

  const itemResults: FinishResultPlan[] = []
  let anyFail = false

  for (const item of input.items) {
    const parsed = parseOneResult(item, byItem.get(item.id))
    if (!parsed.ok) {
      return { ok: false, error: parsed.error, wrote: false }
    }
    if (item.response === 'pass_fail' && parsed.plan.value === 'fail') {
      anyFail = true
    }
    // Skip empty optional rows so we do not write blank noise.
    const emptyOptional =
      !item.required &&
      !parsed.plan.value &&
      parsed.plan.mediaIds.length === 0 &&
      !parsed.plan.ticketId
    if (!emptyOptional) {
      itemResults.push(parsed.plan)
    }
  }

  return {
    ok: true,
    plan: {
      result: anyFail ? 'fail' : 'pass',
      itemResults,
    },
  }
}
