/**
 * Company contract persistence.
 * Caller passes submissionId, address, and ev_id. Does not read Forms or
 * Onboarding tables. Does not call the Core signature / DocuSign port.
 */

import 'server-only'

import { and, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { db } from '@/core/db'

import type { DocumentLinkRecord } from './links'
import { isDocumentSubjectKind } from './links-rules'
import {
  decideCountersignCompanyContract,
  decideSendCompanyContract,
  decideSignCompanyContract,
  decideVoidCompanyContract,
  validateCountersignCompanyContract,
  validateSendCompanyContract,
  validateSignCompanyContract,
  validateVoidCompanyContract,
  type CountersignCompanyContractInput,
  type SendCompanyContractInput,
  type SignCompanyContractInput,
  type VoidCompanyContractInput,
} from './company-contract-rules'
import type { CompanyContractResult } from './company-contract'
import { sfDocumentsLinks } from '@/modules/documents/schema'

function newLinkId(): string {
  return `dlink_${randomUUID().replace(/-/g, '')}`
}

function mapLink(
  row: typeof sfDocumentsLinks.$inferSelect,
): DocumentLinkRecord | null {
  const kind = (row.subjectKind ?? '').trim()
  if (!isDocumentSubjectKind(kind)) return null
  return {
    id: row.id,
    subjectKind: kind,
    subjectId: (row.subjectId ?? '').trim(),
    templateId: (row.templateId ?? '').trim(),
    mediaId: (row.mediaId ?? '').trim(),
    title: (row.title ?? '').trim(),
    status: (row.status ?? '').trim(),
    providerId: (row.providerId ?? '').trim(),
    envelopeId: (row.envelopeId ?? '').trim(),
    generation: Number(row.generation ?? 1) || 1,
    createdAt: row.createdAt,
    createdBy: (row.createdBy ?? '').trim(),
    submissionId: (row.submissionId ?? '').trim(),
    address: (row.address ?? '').trim(),
    evId: (row.evId ?? '').trim(),
    signerUserId: (row.signerUserId ?? '').trim(),
    signerSignatureMediaId: (row.signerSignatureMediaId ?? '').trim(),
    countersignerUserId: (row.countersignerUserId ?? '').trim(),
    countersignerSignatureMediaId: (row.countersignerSignatureMediaId ?? '').trim(),
  }
}

async function findLinkByTemplate(input: {
  subjectKind: string
  subjectId: string
  templateId: string
}): Promise<DocumentLinkRecord | null> {
  const rows = await db
    .select()
    .from(sfDocumentsLinks)
    .where(
      and(
        eq(sfDocumentsLinks.subjectKind, input.subjectKind),
        eq(sfDocumentsLinks.subjectId, input.subjectId),
        eq(sfDocumentsLinks.templateId, input.templateId),
      ),
    )
  const mapped = rows
    .map(mapLink)
    .filter((row): row is DocumentLinkRecord => row !== null)
    .sort((a, b) => b.generation - a.generation)
  return mapped[0] ?? null
}

function linkValues(link: DocumentLinkRecord) {
  return {
    id: link.id,
    subjectKind: link.subjectKind,
    subjectId: link.subjectId,
    templateId: link.templateId,
    mediaId: link.mediaId,
    title: link.title,
    status: link.status,
    providerId: link.providerId,
    envelopeId: link.envelopeId,
    generation: link.generation,
    submissionId: link.submissionId,
    address: link.address,
    evId: link.evId,
    signerUserId: link.signerUserId,
    signerSignatureMediaId: link.signerSignatureMediaId,
    countersignerUserId: link.countersignerUserId,
    countersignerSignatureMediaId: link.countersignerSignatureMediaId,
    createdAt: link.createdAt,
    createdBy: link.createdBy,
  }
}

async function persistLink(
  kind: 'insert' | 'update' | 'upsert',
  link: DocumentLinkRecord,
): Promise<void> {
  if (kind === 'insert') {
    await db.insert(sfDocumentsLinks).values(linkValues(link))
    return
  }
  await db
    .update(sfDocumentsLinks)
    .set({
      mediaId: link.mediaId,
      title: link.title,
      status: link.status,
      providerId: link.providerId,
      envelopeId: link.envelopeId,
      generation: link.generation,
      submissionId: link.submissionId,
      address: link.address,
      evId: link.evId,
      signerUserId: link.signerUserId,
      signerSignatureMediaId: link.signerSignatureMediaId,
      countersignerUserId: link.countersignerUserId,
      countersignerSignatureMediaId: link.countersignerSignatureMediaId,
      createdBy: link.createdBy,
    })
    .where(eq(sfDocumentsLinks.id, link.id))
}

export async function sendCompanyContractInStore(
  input: SendCompanyContractInput,
): Promise<CompanyContractResult> {
  const parsed = validateSendCompanyContract(input)
  if (!parsed.ok) return parsed

  const current = await findLinkByTemplate({
    subjectKind: parsed.values.subjectKind,
    subjectId: parsed.values.subjectId,
    templateId: parsed.values.templateId,
  })
  const decision = decideSendCompanyContract(current, parsed.values, {
    newId: newLinkId,
  })
  if (!decision.ok) return decision
  await persistLink(
    decision.write.kind === 'insert' ? 'insert' : 'update',
    decision.write.link,
  )
  return { ok: true, link: decision.write.link }
}

export async function signCompanyContractInStore(
  input: SignCompanyContractInput,
): Promise<CompanyContractResult> {
  const parsed = validateSignCompanyContract(input)
  if (!parsed.ok) return parsed

  const current = await findLinkByTemplate({
    subjectKind: parsed.values.subjectKind,
    subjectId: parsed.values.subjectId,
    templateId: parsed.values.templateId,
  })
  const decision = decideSignCompanyContract(current, parsed.values, {
    newId: newLinkId,
  })
  if (!decision.ok) return decision

  for (const write of decision.writes) {
    await persistLink(write.kind === 'insert' ? 'insert' : 'update', write.link)
  }
  return { ok: true, link: decision.signed, waiting: decision.waiting }
}

export async function countersignCompanyContractInStore(
  input: CountersignCompanyContractInput,
): Promise<CompanyContractResult> {
  const parsed = validateCountersignCompanyContract(input)
  if (!parsed.ok) return parsed

  const current = await findLinkByTemplate({
    subjectKind: parsed.values.subjectKind,
    subjectId: parsed.values.subjectId,
    templateId: parsed.values.templateId,
  })
  const decision = decideCountersignCompanyContract(current, parsed.values)
  if (!decision.ok) return decision
  await persistLink('update', decision.write.link)
  return { ok: true, link: decision.write.link }
}

export async function voidCompanyContractInStore(
  input: VoidCompanyContractInput,
): Promise<CompanyContractResult> {
  const parsed = validateVoidCompanyContract(input)
  if (!parsed.ok) return parsed

  const current = await findLinkByTemplate({
    subjectKind: parsed.values.subjectKind,
    subjectId: parsed.values.subjectId,
    templateId: parsed.values.templateId,
  })
  const decision = decideVoidCompanyContract(current)
  if (!decision.ok) return decision
  await persistLink('update', decision.write.link)
  return { ok: true, link: decision.write.link }
}
