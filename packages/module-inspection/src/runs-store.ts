/**
 * Inspection run + item-result store (I3).
 * Start and finish use pure run-rules. Finish writes run result + item
 * results in one transaction. A fail does not call another pack.
 */

import 'server-only'

import { and, asc, count, desc, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'

import {
  planFinishRun,
  planStartRun,
  type FinishResultInput,
} from './run-rules'
import { sfInspectionResults, sfInspectionRuns } from '@/modules/inspection/schema'
import {
  getTemplateById,
  getTemplateByKey,
  listItemsForTemplate,
} from './templates-store'
import type {
  InspectionResultRecord,
  InspectionRunRecord,
  InspectionRunResult,
} from './types'

function newRunId(): string {
  return `irun_${randomUUID().replace(/-/g, '')}`
}

function newResultId(): string {
  return `ires_${randomUUID().replace(/-/g, '')}`
}

function mapRunResult(raw: string | null | undefined): InspectionRunResult {
  const value = (raw ?? '').trim()
  if (value === 'pass' || value === 'fail' || value === 'incomplete') return value
  return 'incomplete'
}

function mapRun(row: typeof sfInspectionRuns.$inferSelect): InspectionRunRecord {
  return {
    id: row.id,
    templateKey: (row.templateKey ?? '').trim(),
    subjectKind: (row.subjectKind ?? '').trim(),
    subjectId: (row.subjectId ?? '').trim(),
    subjectLabel: (row.subjectLabel ?? '').trim(),
    inspectorUserId: (row.inspectorUserId ?? '').trim(),
    startedAt: row.startedAt,
    finishedAt: row.finishedAt ?? null,
    result: mapRunResult(row.result),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mapResult(row: typeof sfInspectionResults.$inferSelect): InspectionResultRecord {
  const mediaRaw = row.mediaIds
  const mediaIds = Array.isArray(mediaRaw)
    ? mediaRaw.map((id) => String(id ?? '').trim()).filter(Boolean)
    : []
  return {
    id: row.id,
    runId: (row.runId ?? '').trim(),
    itemId: (row.itemId ?? '').trim(),
    value: (row.value ?? '').trim(),
    mediaIds,
    ticketId: (row.ticketId ?? '').trim(),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function getRunById(runId: string): Promise<InspectionRunRecord | null> {
  const id = runId.trim()
  if (!id) return null
  const rows = await db
    .select()
    .from(sfInspectionRuns)
    .where(eq(sfInspectionRuns.id, id))
    .limit(1)
  const row = rows[0]
  return row ? mapRun(row) : null
}

export async function listOpenRunsInStore(): Promise<InspectionRunRecord[]> {
  const rows = await db
    .select()
    .from(sfInspectionRuns)
    .where(eq(sfInspectionRuns.result, 'incomplete'))
    .orderBy(desc(sfInspectionRuns.startedAt))
  return rows.map(mapRun)
}

/** All runs (Company home counts). Newest started first. */
export async function listRunsInStore(): Promise<InspectionRunRecord[]> {
  const rows = await db
    .select()
    .from(sfInspectionRuns)
    .orderBy(desc(sfInspectionRuns.startedAt))
  return rows.map(mapRun)
}

/** Runs for one subject kind + id. Caller gates unknown kinds. */
export async function listRunsForSubjectInStore(input: {
  subjectKind: string
  subjectId: string
}): Promise<InspectionRunRecord[]> {
  const subjectKind = input.subjectKind.trim()
  const subjectId = input.subjectId.trim()
  if (!subjectKind || !subjectId) return []
  const rows = await db
    .select()
    .from(sfInspectionRuns)
    .where(
      and(
        eq(sfInspectionRuns.subjectKind, subjectKind),
        eq(sfInspectionRuns.subjectId, subjectId),
      ),
    )
    .orderBy(desc(sfInspectionRuns.startedAt))
  return rows.map(mapRun)
}

export async function listResultsForRun(
  runId: string,
): Promise<InspectionResultRecord[]> {
  const id = runId.trim()
  if (!id) return []
  const rows = await db
    .select()
    .from(sfInspectionResults)
    .where(eq(sfInspectionResults.runId, id))
    .orderBy(asc(sfInspectionResults.createdAt))
  return rows.map(mapResult)
}

/** Real run count for a template key (I2 delete gate). */
export async function countRunsForTemplateKey(templateKey: string): Promise<number> {
  const key = templateKey.trim()
  if (!key) return 0
  const rows = await db
    .select({ value: count() })
    .from(sfInspectionRuns)
    .where(eq(sfInspectionRuns.templateKey, key))
  return Number(rows[0]?.value ?? 0)
}

export async function hasOpenRunForSubject(input: {
  templateKey: string
  subjectKind: string
  subjectId: string
}): Promise<boolean> {
  const templateKey = input.templateKey.trim()
  const subjectKind = input.subjectKind.trim()
  const subjectId = input.subjectId.trim()
  if (!templateKey || !subjectKind || !subjectId) return false
  const rows = await db
    .select({ id: sfInspectionRuns.id })
    .from(sfInspectionRuns)
    .where(
      and(
        eq(sfInspectionRuns.templateKey, templateKey),
        eq(sfInspectionRuns.subjectKind, subjectKind),
        eq(sfInspectionRuns.subjectId, subjectId),
        eq(sfInspectionRuns.result, 'incomplete'),
      ),
    )
    .limit(1)
  return Boolean(rows[0])
}

export type StartRunStoreResult =
  | { ok: true; run: InspectionRunRecord }
  | { ok: false; error: string; wrote: false; reason?: 'disabled' | 'rate_limited' }

export async function startRunInStore(input: {
  packEnabled: boolean
  rateLimitOk: boolean
  templateId: string
  subjectId: unknown
  subjectLabel: unknown
  inspectorUserId: unknown
}): Promise<StartRunStoreResult> {
  const template = await getTemplateById(input.templateId)
  const open =
    template != null
      ? await hasOpenRunForSubject({
          templateKey: template.key,
          subjectKind: template.subjectKind,
          subjectId: String(input.subjectId ?? '').trim(),
        })
      : false

  const planned = planStartRun({
    packEnabled: input.packEnabled,
    rateLimitOk: input.rateLimitOk,
    template: template
      ? {
          key: template.key,
          subjectKind: template.subjectKind,
          enabled: template.enabled,
        }
      : null,
    subjectId: input.subjectId,
    subjectLabel: input.subjectLabel,
    inspectorUserId: input.inspectorUserId,
    hasOpenRun: open,
  })
  if (!planned.ok) return planned

  const id = newRunId()
  const now = new Date()
  await db.insert(sfInspectionRuns).values({
    id,
    templateKey: planned.run.templateKey,
    subjectKind: planned.run.subjectKind,
    subjectId: planned.run.subjectId,
    subjectLabel: planned.run.subjectLabel,
    inspectorUserId: planned.run.inspectorUserId,
    startedAt: now,
    finishedAt: null,
    result: 'incomplete',
    createdAt: now,
    updatedAt: now,
  })

  const saved = await getRunById(id)
  if (!saved) return { ok: false, error: 'Failed to start run.', wrote: false }
  return { ok: true, run: saved }
}

export type FinishRunStoreResult =
  | { ok: true; run: InspectionRunRecord; results: InspectionResultRecord[] }
  | { ok: false; error: string; wrote: false; reason?: 'disabled' | 'rate_limited' }

export async function finishRunInStore(input: {
  packEnabled: boolean
  rateLimitOk: boolean
  runId: string
  results: readonly FinishResultInput[]
}): Promise<FinishRunStoreResult> {
  const run = await getRunById(input.runId)
  const template = run ? await getTemplateByKey(run.templateKey) : null
  const items = template ? await listItemsForTemplate(template.id) : []

  const planned = planFinishRun({
    packEnabled: input.packEnabled,
    rateLimitOk: input.rateLimitOk,
    run: run ? { id: run.id, result: run.result } : null,
    items: items.map((item) => ({
      id: item.id,
      label: item.label,
      response: item.response,
      required: item.required,
    })),
    results: input.results,
  })
  if (!planned.ok) return planned

  const finishedAt = new Date()
  const runId = input.runId.trim()
  const resultRows = planned.plan.itemResults.map((row) => ({
    id: newResultId(),
    runId,
    itemId: row.itemId,
    value: row.value,
    mediaIds: row.mediaIds,
    ticketId: row.ticketId,
    createdAt: finishedAt,
    updatedAt: finishedAt,
  }))

  await db.transaction(async (tx) => {
    await tx
      .update(sfInspectionRuns)
      .set({
        result: planned.plan.result,
        finishedAt,
        updatedAt: finishedAt,
      })
      .where(eq(sfInspectionRuns.id, runId))

    if (resultRows.length > 0) {
      await tx.insert(sfInspectionResults).values(resultRows)
    }
  })

  const saved = await getRunById(runId)
  if (!saved) return { ok: false, error: 'Failed to finish run.', wrote: false }
  const results = await listResultsForRun(saved.id)
  return { ok: true, run: saved, results }
}
