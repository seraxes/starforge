/**
 * product:documents account doors — export / hide / purge.
 *
 * Core calls these through `loadModuleDoor('documents-api-server')`.
 * Hide keeps every registered table’s rows. Purge runs only when Core asks
 * after retention + final approval. This pack does not own the one-year clock.
 * A staff account is refused by the member hide flow (`staff_account`).
 *
 * Public absence while retained uses Core `sf_users.hiddenAt`.
 */

import type { DocumentLinkRecord } from './links'
import type { DocumentTemplateRecord } from './render-rules'
import type { DocumentSignatureReceipt } from './signing'

/** Every `sf_documents_*` table must appear here with export, hide, and purge. */
export const DOCUMENTS_ACCOUNT_TABLE_NAMES = [
  'sf_documents_links',
  'sf_documents_templates',
  'sf_documents_signature_receipts',
] as const

export type DocumentsAccountTableName =
  (typeof DOCUMENTS_ACCOUNT_TABLE_NAMES)[number]

export type AccountLinkRow = DocumentLinkRecord
export type AccountTemplateRow = DocumentTemplateRecord
export type AccountReceiptRow = DocumentSignatureReceipt

export type DocumentsAccountBag = {
  links: Map<string, AccountLinkRow>
  templates: Map<string, AccountTemplateRow>
  receipts: Map<string, AccountReceiptRow>
}

export type DocumentsAccountTableHandlers = {
  table: DocumentsAccountTableName
  exportRows: (bag: DocumentsAccountBag, userId: string) => unknown[]
  /** Must keep rows. */
  hide: (bag: DocumentsAccountBag, userId: string, now: Date) => void
  /** Hard-delete this user’s rows from the table. */
  purge: (bag: DocumentsAccountBag, userId: string) => void
}

export type AccountDoorRefuseReason =
  | 'invalid'
  | 'disabled'
  | 'staff_account'
  | 'not_found'

export type AccountHideResult =
  | { ok: true; purged: false }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountPurgeResult =
  | { ok: true; purged: true }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountExportPayload = {
  exportedAt: string
  userId: string
  tables: Record<DocumentsAccountTableName, unknown[]>
}

/** Parse `pgTable('sf_documents_…')` names from Documents schema.ts source text. */
export function listSfDocumentsTablesFromSchemaSource(source: string): string[] {
  const found = new Set<string>()
  for (const match of source.matchAll(
    /pgTable\(\s*['"](sf_documents_[a-z0-9_]+)['"]/g,
  )) {
    const name = match[1]
    if (name) found.add(name)
  }
  return [...found].sort()
}

export function listRegisteredDocumentsAccountTables(): DocumentsAccountTableName[] {
  return [...DOCUMENTS_ACCOUNT_TABLE_NAMES]
}

function emptyBag(): DocumentsAccountBag {
  return {
    links: new Map(),
    templates: new Map(),
    receipts: new Map(),
  }
}

/** Subject is this member (Leaving / Resources handover / company contract). */
export function linkSubjectOwnedByUser(
  row: AccountLinkRow,
  userId: string,
): boolean {
  return (
    (row.subjectKind === 'user' || row.subjectKind === 'onboarding') &&
    row.subjectId === userId
  )
}

/** This member is the subject or an actor on the link. */
export function linkTouchesUser(row: AccountLinkRow, userId: string): boolean {
  return (
    linkSubjectOwnedByUser(row, userId) ||
    row.signerUserId === userId ||
    row.countersignerUserId === userId ||
    row.createdBy === userId
  )
}

function ownedLinkIds(bag: DocumentsAccountBag, userId: string): Set<string> {
  return new Set(
    [...bag.links.values()]
      .filter((row) => linkSubjectOwnedByUser(row, userId))
      .map((row) => row.id),
  )
}

function exportedLinkIds(bag: DocumentsAccountBag, userId: string): Set<string> {
  return new Set(
    [...bag.links.values()]
      .filter((row) => linkTouchesUser(row, userId))
      .map((row) => row.id),
  )
}

/** Registry: one entry per `sf_documents_*` table with export / hide / purge. */
export const DOCUMENTS_ACCOUNT_REGISTRY: readonly DocumentsAccountTableHandlers[] =
  [
    {
      table: 'sf_documents_links',
      exportRows: (bag, userId) =>
        [...bag.links.values()].filter((row) => linkTouchesUser(row, userId)),
      hide: () => {
        /* keep rows — public absence uses Core sf_users.hiddenAt */
      },
      purge: (bag, userId) => {
        for (const [id, row] of bag.links) {
          if (linkSubjectOwnedByUser(row, userId)) {
            bag.links.delete(id)
            continue
          }
          if (
            row.createdBy === userId ||
            row.signerUserId === userId ||
            row.countersignerUserId === userId
          ) {
            bag.links.set(id, {
              ...row,
              createdBy: row.createdBy === userId ? '' : row.createdBy,
              signerUserId: row.signerUserId === userId ? '' : row.signerUserId,
              countersignerUserId:
                row.countersignerUserId === userId
                  ? ''
                  : row.countersignerUserId,
            })
          }
        }
      },
    },
    {
      table: 'sf_documents_templates',
      exportRows: () => [],
      hide: () => {
        /* site catalog — keep */
      },
      purge: () => {
        /* site catalog — not purged with a member */
      },
    },
    {
      table: 'sf_documents_signature_receipts',
      exportRows: (bag, userId) => {
        const links = exportedLinkIds(bag, userId)
        return [...bag.receipts.values()].filter((row) => links.has(row.linkId))
      },
      hide: () => {
        /* keep rows */
      },
      purge: (bag, userId) => {
        const owned = ownedLinkIds(bag, userId)
        for (const [id, row] of bag.receipts) {
          if (owned.has(row.linkId)) bag.receipts.delete(id)
        }
      },
    },
  ]

/**
 * GDPR-style export of this member’s Documents rows.
 * Returns null when userId is empty (caller treats as omit).
 */
export function exportOwnDocumentsRecord(
  bag: DocumentsAccountBag,
  userId: string,
  opts?: { now?: Date },
): AccountExportPayload | null {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = {} as Record<DocumentsAccountTableName, unknown[]>
  for (const handlers of DOCUMENTS_ACCOUNT_REGISTRY) {
    tables[handlers.table] = handlers.exportRows(bag, id)
  }
  return {
    exportedAt: now.toISOString(),
    userId: id,
    tables,
  }
}

/**
 * Member / Core hide door. Keeps every table’s rows.
 * Never calls purge. Staff accounts are refused (`staff_account`).
 */
export function hideOwnedDocumentsContent(
  bag: DocumentsAccountBag,
  input: { userId: string; isStaff?: boolean },
  opts?: { now?: Date },
): AccountHideResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }

  const now = opts?.now ?? new Date()
  for (const handlers of DOCUMENTS_ACCOUNT_REGISTRY) {
    handlers.hide(bag, userId, now)
  }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s rows from every registered table.
 * Not called by the member hide flow. Receipts run before links so ownership is known.
 */
export function purgeOwnDocumentsRecord(
  bag: DocumentsAccountBag,
  input: { userId: string },
): AccountPurgeResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  const byTable = new Map(
    DOCUMENTS_ACCOUNT_REGISTRY.map((row) => [row.table, row]),
  )
  const order: DocumentsAccountTableName[] = [
    'sf_documents_signature_receipts',
    'sf_documents_links',
    'sf_documents_templates',
  ]
  for (const table of order) {
    byTable.get(table)?.purge(bag, userId)
  }
  return { ok: true, purged: true }
}

/**
 * In-memory account bag for unit tests.
 * Optional `onPurge` / `onHide` let tests assert the member path never purges.
 */
export function createAccountMemory(opts?: {
  now?: () => Date
  onPurge?: (userId: string) => void
  onHide?: (userId: string) => void
}): {
  bag: DocumentsAccountBag
  exportOwn: (userId: string) => AccountExportPayload | null
  hideOwned: (input: { userId: string; isStaff?: boolean }) => AccountHideResult
  purgeOwn: (input: { userId: string }) => AccountPurgeResult
  seedLink: (row: AccountLinkRow) => void
  seedTemplate: (row: AccountTemplateRow) => void
  seedReceipt: (row: AccountReceiptRow) => void
  countOwnedLinks: (userId: string) => number
} {
  const bag = emptyBag()
  const now = opts?.now ?? (() => new Date())

  return {
    bag,
    exportOwn: (userId) =>
      exportOwnDocumentsRecord(bag, userId, { now: now() }),
    hideOwned: (input) => {
      opts?.onHide?.(input.userId.trim())
      return hideOwnedDocumentsContent(bag, input, { now: now() })
    },
    purgeOwn: (input) => {
      opts?.onPurge?.(input.userId.trim())
      return purgeOwnDocumentsRecord(bag, input)
    },
    seedLink: (row) => {
      bag.links.set(row.id, row)
    },
    seedTemplate: (row) => {
      bag.templates.set(row.id, row)
    },
    seedReceipt: (row) => {
      bag.receipts.set(row.id, row)
    },
    countOwnedLinks: (userId) =>
      [...bag.links.values()].filter((row) =>
        linkSubjectOwnedByUser(row, userId),
      ).length,
  }
}
