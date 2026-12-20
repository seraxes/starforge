/**
 * product:documents account doors — DB path for export / hide / purge.
 *
 * Exposed on `@/modules/documents/api.server` for `loadModuleDoor('documents-api-server')`.
 * Hide keeps rows. Purge deletes this user’s Documents rows (Core retention only).
 */

import 'server-only'

import { and, eq, inArray, or } from 'drizzle-orm'

import { db } from '@/core/db'

import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  DocumentsAccountTableName,
} from './account'
import { DOCUMENTS_ACCOUNT_TABLE_NAMES } from './account'
import {
  sfDocumentsLinks,
  sfDocumentsSignatureReceipts,
} from '@/modules/documents/schema'

function emptyTables(): Record<DocumentsAccountTableName, unknown[]> {
  const tables = {} as Record<DocumentsAccountTableName, unknown[]>
  for (const name of DOCUMENTS_ACCOUNT_TABLE_NAMES) {
    tables[name] = []
  }
  return tables
}

function ownedSubjectWhere(userId: string) {
  return and(
    or(
      eq(sfDocumentsLinks.subjectKind, 'user'),
      eq(sfDocumentsLinks.subjectKind, 'onboarding'),
    )!,
    eq(sfDocumentsLinks.subjectId, userId),
  )!
}

function touchesUserWhere(userId: string) {
  return or(
    ownedSubjectWhere(userId),
    eq(sfDocumentsLinks.signerUserId, userId),
    eq(sfDocumentsLinks.countersignerUserId, userId),
    eq(sfDocumentsLinks.createdBy, userId),
  )!
}

/**
 * Export this member’s Documents rows for account download.
 * Null when userId is empty.
 */
export async function exportOwnDocumentsRecordFromDb(
  userId: string,
  opts?: { now?: Date },
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = emptyTables()

  tables.sf_documents_templates = []

  tables.sf_documents_links = await db
    .select()
    .from(sfDocumentsLinks)
    .where(touchesUserWhere(id))

  const exportedIds = (tables.sf_documents_links as { id: string }[]).map(
    (row) => row.id,
  )

  tables.sf_documents_signature_receipts =
    exportedIds.length > 0
      ? await db
          .select()
          .from(sfDocumentsSignatureReceipts)
          .where(inArray(sfDocumentsSignatureReceipts.linkId, exportedIds))
      : []

  return { exportedAt: now.toISOString(), userId: id, tables }
}

/**
 * Member / Core hide door. Keeps every Documents row.
 * Never calls purge. Staff accounts are refused.
 */
export async function hideOwnedDocumentsContentInDb(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s Documents rows.
 * Not invoked by hideOwnedDocumentsContent.
 */
export async function purgeOwnDocumentsRecordFromDb(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  await db.transaction(async (tx) => {
    const ownedLinkIds = (
      await tx
        .select({ id: sfDocumentsLinks.id })
        .from(sfDocumentsLinks)
        .where(ownedSubjectWhere(userId))
    ).map((row) => row.id)

    if (ownedLinkIds.length > 0) {
      await tx
        .delete(sfDocumentsSignatureReceipts)
        .where(inArray(sfDocumentsSignatureReceipts.linkId, ownedLinkIds))
      await tx
        .delete(sfDocumentsLinks)
        .where(inArray(sfDocumentsLinks.id, ownedLinkIds))
    }

    await tx
      .update(sfDocumentsLinks)
      .set({ createdBy: '' })
      .where(eq(sfDocumentsLinks.createdBy, userId))
    await tx
      .update(sfDocumentsLinks)
      .set({ signerUserId: '' })
      .where(eq(sfDocumentsLinks.signerUserId, userId))
    await tx
      .update(sfDocumentsLinks)
      .set({ countersignerUserId: '' })
      .where(eq(sfDocumentsLinks.countersignerUserId, userId))
  })

  return { ok: true, purged: true }
}
