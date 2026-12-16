/**
 * Pure Inspection listRunsForSubject + Company home row planning (I4).
 * Store / door call these; unit tests hit this module without a database.
 *
 * Subject kinds come from templates (site-declared strings). A kind that no
 * template uses is refused. Pass runs are not a Company home row.
 */

import type { CompanyHomeRow } from '@/core/company-home/types'

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

/**
 * Known subject kinds = distinct non-empty subjectKind values from templates.
 * Disabled templates still count — the kind is declared.
 */
export function collectKnownSubjectKinds(
  templates: ReadonlyArray<{ subjectKind: string }>,
): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const row of templates) {
    const kind = asTrimmed(row.subjectKind)
    if (!kind || seen.has(kind)) continue
    seen.add(kind)
    out.push(kind)
  }
  return out
}

/**
 * List runs for one subject. Empty kind / empty id refused.
 * A kind that no template uses is refused.
 * Known kind with no matching runs → [].
 */
export function planListRunsForSubject<
  T extends { subjectKind: string; subjectId: string },
>(input: {
  subjectKind: unknown
  subjectId: unknown
  knownSubjectKinds: readonly string[]
  runs: readonly T[]
}): { ok: true; runs: T[] } | { ok: false; error: string } {
  const subjectKind = asTrimmed(input.subjectKind)
  const subjectId = asTrimmed(input.subjectId)
  if (!subjectKind) {
    return { ok: false, error: 'Subject kind is required.' }
  }
  if (!subjectId) {
    return { ok: false, error: 'Subject id is required.' }
  }
  const known = new Set(
    input.knownSubjectKinds.map((k) => asTrimmed(k)).filter(Boolean),
  )
  if (!known.has(subjectKind)) {
    return { ok: false, error: 'Unknown subject kind.' }
  }
  return {
    ok: true,
    runs: input.runs.filter(
      (row) =>
        asTrimmed(row.subjectKind) === subjectKind &&
        asTrimmed(row.subjectId) === subjectId,
    ),
  }
}

/**
 * Company home rows: unfinished (incomplete) and failed.
 * Tone warning when the count is above zero. Pass is not a row.
 * href is always /admin/inspection.
 */
export function planInspectionHomeSummary(
  runs: ReadonlyArray<{ result: string }>,
): CompanyHomeRow[] {
  let unfinished = 0
  let failed = 0
  for (const run of runs) {
    const result = asTrimmed(run.result)
    if (result === 'incomplete') unfinished += 1
    else if (result === 'fail') failed += 1
  }

  return [
    {
      key: 'inspection.unfinished',
      label: 'Unfinished inspections',
      count: unfinished,
      href: '/admin/inspection',
      tone: unfinished > 0 ? 'warning' : 'default',
    },
    {
      key: 'inspection.failed',
      label: 'Failed inspections',
      count: failed,
      href: '/admin/inspection',
      tone: failed > 0 ? 'warning' : 'default',
    },
  ]
}
