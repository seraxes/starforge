/**
 * Support S7 import gate.
 * Import and write for a record type are refused while that type’s
 * reconcile has not passed. This slice writes nothing even after a
 * matching pass (`import is not started`). Comparers keep writing
 * nothing. Does not import db. Does not invent a Joomla column map.
 * Joomla stays the system of record until that type’s reconcile passes.
 */

export type SupportImportRecordType =
  | 'service_issue'
  | 'damage'
  | 'work_report'
  | 'item_request'
  | 'delay_report'

export type SupportReconcileGateResult = {
  ok: boolean
  error?: string
  matched: number
  missingInStarforge: number
  missingInExport: number
  duplicateRows: number
  mismatches: readonly unknown[]
}

export type SupportImportResult = {
  ok: false
  error: string
  wrote: false
  systemOfRecord: 'joomla'
}

const RECORD_LABEL: Record<SupportImportRecordType, string> = {
  service_issue: 'Service-issue',
  damage: 'Damage',
  work_report: 'Work-report',
  item_request: 'Item-request',
  delay_report: 'Delay-report',
}

function importRefusal(error: string): SupportImportResult {
  return {
    ok: false,
    error,
    wrote: false,
    systemOfRecord: 'joomla',
  }
}

/**
 * Reconcile passes only when the comparer ran and every row matched.
 * A mismatch, duplicate, empty export, or miss keeps Joomla as the
 * system of record.
 */
export function supportReconcilePassed(
  result: SupportReconcileGateResult,
): boolean {
  return (
    result.ok === true &&
    result.missingInStarforge === 0 &&
    result.missingInExport === 0 &&
    result.duplicateRows === 0 &&
    result.mismatches.length === 0
  )
}

/** Joomla stays the system of record until this record type’s reconcile passes. */
export function supportSystemOfRecord(
  result: SupportReconcileGateResult | null,
): 'joomla' | 'starforge' {
  if (result && supportReconcilePassed(result)) return 'starforge'
  return 'joomla'
}

/**
 * Import Support rows from an export. Refused while that type’s
 * reconcile has not passed. This slice does not import Joomla rows
 * even after a pass. Writes nothing. Does not invent a column map.
 */
export function importSupportRows(input: {
  recordType: SupportImportRecordType
  reconcile: SupportReconcileGateResult
  exportRows: readonly unknown[]
  tickets: unknown[]
}): SupportImportResult {
  void input.exportRows
  void input.tickets
  const label = RECORD_LABEL[input.recordType]
  if (!label) {
    return importRefusal('Unknown Support import record type.')
  }
  if (!supportReconcilePassed(input.reconcile)) {
    return importRefusal(`${label} reconcile has not passed.`)
  }
  return importRefusal(`${label} import is not started.`)
}

/**
 * Write Support rows from an export. Same gate as import:
 * refused while that type’s reconcile has not passed. Writes nothing.
 */
export function writeSupportRows(input: {
  recordType: SupportImportRecordType
  reconcile: SupportReconcileGateResult
  exportRows: readonly unknown[]
  tickets: unknown[]
}): SupportImportResult {
  return importSupportRows(input)
}
