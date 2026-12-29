/**
 * Documents serve-time media access (pure). Does not import db.
 * A company-contract file is bound when a link stores that mediaId and a
 * submission id. The courier is the subject owner or the signer. Documents
 * staff may download. Anyone else is refused.
 */

import type { DocumentLinkRecord } from './links'
import { decideDocumentsStaffEdit } from './staff'

export type DocumentsMediaServeDecision =
  | { bound: false }
  | { bound: true; allow: false }
  | { bound: true; allow: true }

export type DocumentsContractServeLink = Pick<
  DocumentLinkRecord,
  'subjectKind' | 'subjectId' | 'submissionId' | 'signerUserId' | 'mediaId'
>

/** A company-contract row pins a submission id. Other document links stay unbound here. */
export function linkIsDocumentsContract(
  link: Pick<DocumentLinkRecord, 'submissionId' | 'mediaId'> | null | undefined,
): boolean {
  if (!link) return false
  return Boolean(link.submissionId.trim() && link.mediaId.trim())
}

/**
 * Courier owns the onboarding / user subject (same match as account export),
 * or is the stored signer.
 */
export function viewerIsDocumentsContractCourier(
  link: DocumentsContractServeLink,
  viewerUserId: string | null,
): boolean {
  const viewer = (viewerUserId ?? '').trim()
  if (!viewer) return false
  if (
    (link.subjectKind === 'user' || link.subjectKind === 'onboarding') &&
    link.subjectId === viewer
  ) {
    return true
  }
  return link.signerUserId.trim() === viewer
}

/**
 * Serve decision for a media id. Unbound → continue to Chat / Social.
 * Bound and Documents off, a guest, a stranger, or a missing courier match
 * → deny. Courier of that contract, or Documents staff, → allow.
 */
export function decideDocumentsMediaServe(input: {
  bound: boolean
  documentsEnabled: boolean
  viewerUserId: string | null
  isCourier: boolean
  isStaff: boolean
}): DocumentsMediaServeDecision {
  if (!input.bound) return { bound: false }
  if (!input.documentsEnabled) return { bound: true, allow: false }
  if (input.isStaff) return { bound: true, allow: true }
  const viewer = input.viewerUserId?.trim() || ''
  if (!viewer) return { bound: true, allow: false }
  if (input.isCourier) return { bound: true, allow: true }
  return { bound: true, allow: false }
}

export function documentsStaffMayServe(input: {
  isAppAdmin: boolean
  hasDocumentsEditGrant: boolean
}): boolean {
  return decideDocumentsStaffEdit(input)
}

/** Postgres undefined_table on an `sf_documents_*` relation only. */
export function isMissingDocumentsTableError(error: unknown): boolean {
  let current: unknown = error
  for (let depth = 0; current && depth < 4; depth += 1) {
    const item = current as { code?: unknown; message?: unknown; cause?: unknown }
    const message = typeof item.message === 'string' ? item.message : String(current)
    if (/(?<!of )relation "sf_documents_[a-z0-9_]+" does not exist/i.test(message)) {
      return true
    }
    if (item.code === '42P01' && /\bsf_documents_[a-z0-9_]+/i.test(message)) {
      return true
    }
    current = item.cause
  }
  return false
}
