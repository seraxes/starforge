/**
 * Company-contract reconcile (QES D6).
 * Compares already-normalized subject + template + generation + media +
 * status + submission + address + ev_id + envelope rows. Does not read
 * Forms, Onboarding, or Fleet tables, does not map Joomla columns, and
 * does not return a write plan. Does not import db. The comparer writes
 * nothing. Joomla stays the system of record until this record type’s
 * reconcile passes. Import stays after that pass.
 */

import { isDocumentSubjectKind } from './links-rules'

export const COMPANY_CONTRACT_RECORD_TYPE = 'company_contract'

export type CompanyContractRowKey = {
  subjectKind: string
  subjectId: string
  templateId: string
  generation: number
  mediaId: string
  status: string
  submissionId: string
  address: string
  evId: string
  providerId: string
  envelopeId: string
}

export type CompanyContractReconcileMismatch = {
  side: 'export' | 'starforge'
  reason: 'missing' | 'duplicate'
  subjectKind: string
  subjectId: string
  templateId: string
  generation: number
  mediaId: string
  status: string
  submissionId: string
  address: string
  evId: string
  providerId: string
  envelopeId: string
}

export type CompanyContractReconcileResult = {
  ok: boolean
  error?: string
  matched: number
  missingInStarforge: number
  missingInExport: number
  duplicateRows: number
  mismatches: CompanyContractReconcileMismatch[]
}

export type CompanyContractImportResult = {
  ok: false
  error: string
  wrote: false
  systemOfRecord: 'joomla'
}

const VALID_STATUSES = new Set(['sent', 'review', 'signed', 'waiting', 'void'])

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function normalizeCompanyContract(row: CompanyContractRowKey): CompanyContractRowKey {
  return {
    subjectKind: asTrimmed(row.subjectKind),
    subjectId: asTrimmed(row.subjectId),
    templateId: asTrimmed(row.templateId),
    generation: row.generation,
    mediaId: asTrimmed(row.mediaId),
    status: asTrimmed(row.status),
    submissionId: asTrimmed(row.submissionId),
    address: asTrimmed(row.address),
    evId: asTrimmed(row.evId),
    providerId: asTrimmed(row.providerId),
    envelopeId: asTrimmed(row.envelopeId),
  }
}

/** Identity is the Documents unique key: subject + template + generation. */
function rowKey(row: CompanyContractRowKey): string {
  return `${row.subjectKind}\0${row.subjectId}\0${row.templateId}\0${row.generation}`
}

function hasRequiredKeys(row: CompanyContractRowKey): boolean {
  return (
    isDocumentSubjectKind(row.subjectKind) &&
    row.subjectId !== '' &&
    row.templateId !== '' &&
    row.mediaId !== '' &&
    row.submissionId !== ''
  )
}

function hasValidGeneration(generation: number): boolean {
  return Number.isInteger(generation) && generation >= 1
}

function isComparable(row: CompanyContractRowKey): boolean {
  return (
    hasRequiredKeys(row) &&
    hasValidGeneration(row.generation) &&
    VALID_STATUSES.has(row.status)
  )
}

function sameCompanyContract(a: CompanyContractRowKey, b: CompanyContractRowKey): boolean {
  if (!isComparable(a) || !isComparable(b)) return false
  return (
    a.subjectKind === b.subjectKind &&
    a.subjectId === b.subjectId &&
    a.templateId === b.templateId &&
    a.generation === b.generation &&
    a.mediaId === b.mediaId &&
    a.status === b.status &&
    a.submissionId === b.submissionId &&
    a.address === b.address &&
    a.evId === b.evId &&
    a.providerId === b.providerId &&
    a.envelopeId === b.envelopeId
  )
}

function toMismatch(
  side: 'export' | 'starforge',
  reason: 'missing' | 'duplicate',
  row: CompanyContractRowKey,
): CompanyContractReconcileMismatch {
  return {
    side,
    reason,
    subjectKind: row.subjectKind,
    subjectId: row.subjectId,
    templateId: row.templateId,
    generation: row.generation,
    mediaId: row.mediaId,
    status: row.status,
    submissionId: row.submissionId,
    address: row.address,
    evId: row.evId,
    providerId: row.providerId,
    envelopeId: row.envelopeId,
  }
}

function emptyRefusal(): CompanyContractReconcileResult {
  return {
    ok: false,
    error: 'Export is empty.',
    matched: 0,
    missingInStarforge: 0,
    missingInExport: 0,
    duplicateRows: 0,
    mismatches: [],
  }
}

function importRefusal(error: string): CompanyContractImportResult {
  return {
    ok: false,
    error,
    wrote: false,
    systemOfRecord: 'joomla',
  }
}

/**
 * Compare one already-normalized company-contract export to Starforge
 * company-contract rows. Writes nothing. Other document links are out of
 * scope.
 */
export function reconcileCompanyContract(input: {
  exportRows: readonly CompanyContractRowKey[]
  links: readonly CompanyContractRowKey[]
}): CompanyContractReconcileResult {
  const exportRows = input.exportRows.map(normalizeCompanyContract)
  if (exportRows.length === 0) return emptyRefusal()

  const links = input.links.map(normalizeCompanyContract)
  const usedLink = new Set<number>()
  const mismatches: CompanyContractReconcileMismatch[] = []
  let matched = 0
  let missingInStarforge = 0
  let duplicateRows = 0

  const seenRow = new Set<string>()
  for (const row of exportRows) {
    const key = rowKey(row)
    if (seenRow.has(key)) {
      duplicateRows += 1
      mismatches.push(toMismatch('export', 'duplicate', row))
      continue
    }
    seenRow.add(key)

    if (!isComparable(row)) {
      missingInStarforge += 1
      mismatches.push(toMismatch('export', 'missing', row))
      continue
    }

    const found = links.findIndex(
      (entry, index) => !usedLink.has(index) && sameCompanyContract(entry, row),
    )
    if (found === -1) {
      missingInStarforge += 1
      mismatches.push(toMismatch('export', 'missing', row))
      continue
    }
    usedLink.add(found)
    matched += 1
  }

  let missingInExport = 0
  links.forEach((entry, index) => {
    if (usedLink.has(index)) return
    missingInExport += 1
    mismatches.push(toMismatch('starforge', 'missing', entry))
  })

  return {
    ok: true,
    matched,
    missingInStarforge,
    missingInExport,
    duplicateRows,
    mismatches,
  }
}

/**
 * Reconcile passes only when the comparer ran and every row matched.
 * A mismatch, duplicate, empty export, or miss keeps Joomla as the
 * system of record.
 */
export function companyContractReconcilePassed(
  result: CompanyContractReconcileResult,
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
export function companyContractSystemOfRecord(
  result: CompanyContractReconcileResult | null,
): 'joomla' | 'starforge' {
  if (result && companyContractReconcilePassed(result)) return 'starforge'
  return 'joomla'
}

/**
 * Import company-contract rows from an export. Refused while reconcile
 * has not passed. This slice does not import Joomla rows even after a
 * pass. Writes nothing. Does not import a parallel file library.
 */
export function importCompanyContractRows(input: {
  reconcile: CompanyContractReconcileResult
  exportRows: readonly CompanyContractRowKey[]
  links: CompanyContractRowKey[]
}): CompanyContractImportResult {
  void input.exportRows
  void input.links
  if (!companyContractReconcilePassed(input.reconcile)) {
    return importRefusal('Company-contract reconcile has not passed.')
  }
  return importRefusal('Company-contract import is not started.')
}

/**
 * Write company-contract rows from an export. Same gate as import:
 * refused while reconcile has not passed. Writes nothing.
 */
export function writeCompanyContractRows(input: {
  reconcile: CompanyContractReconcileResult
  exportRows: readonly CompanyContractRowKey[]
  links: CompanyContractRowKey[]
}): CompanyContractImportResult {
  return importCompanyContractRows(input)
}
