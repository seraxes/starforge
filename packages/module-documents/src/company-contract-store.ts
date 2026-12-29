/**
 * Company contract persistence.
 * Caller passes submissionId, address, and ev_id. Does not read Forms or
 * Onboarding tables. A new send calls the Core signature port and requires
 * a QES-capable provider.
 */

import 'server-only'

import { and, eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'

import { getSignatureProvider } from '@/core/signatures'
import type { SignatureProvider } from '@/core/signatures/types'
import { ingestImageUpload } from '@/core/media/ingest'
import { findMediaById } from '@/core/media/resolve'
import { getMediaStorage } from '@/core/media/storage'
import { db } from '@/core/db'

import type { DocumentLinkRecord } from './links'
import { isDocumentSubjectKind } from './links-rules'
import {
  companyContractLinkIsQes,
  companyContractNewSendStartedQes,
  companyContractProviderIsQesReady,
  companyContractSendIsPinned,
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

async function writeSignedPdfToMedia(input: {
  bytes: Buffer
  title: string
  filename: string
}): Promise<string> {
  const file = new File([new Uint8Array(input.bytes)], input.filename, {
    type: 'application/pdf',
  })
  const saved = await ingestImageUpload({
    file,
    alt: input.title,
    purpose: 'other',
    formAttachment: true,
    decodeToWebp: false,
    resize: false,
  })
  return saved.id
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
  providerOverride?: SignatureProvider,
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

  if (companyContractSendIsPinned(current)) {
    await persistLink(
      decision.write.kind === 'insert' ? 'insert' : 'update',
      decision.write.link,
    )
    return { ok: true, link: decision.write.link }
  }

  const provider = providerOverride ?? getSignatureProvider()
  const info = provider.info()
  if (!companyContractProviderIsQesReady(info)) {
    return {
      ok: false,
      error: 'A QES-capable signature provider is required.',
    }
  }

  const doc = await findMediaById(parsed.values.mediaId)
  const key = (doc?.path || doc?.filename || '').trim()
  const stored = key ? await getMediaStorage().read(key) : null
  if (!stored?.body?.length) {
    return { ok: false, error: 'Could not read document PDF bytes.' }
  }

  const companySignerEmail =
    parsed.values.companySignerEmail || parsed.values.signerEmail
  const created = await provider.createEnvelope({
    idempotencyKey: `${decision.write.link.id}:${decision.write.link.generation}`,
    emailSubject: parsed.values.title || parsed.values.templateId,
    signerEmail: parsed.values.signerEmail,
    signerName: parsed.values.signerName || undefined,
    documentBytes: stored.body,
    documentName: `${parsed.values.templateId}.pdf`,
    level: 'qes',
    signers: [
      {
        email: parsed.values.signerEmail,
        name: parsed.values.signerName || undefined,
        role: 'courier',
        routingOrder: 1,
      },
      {
        email: companySignerEmail,
        name: parsed.values.companySignerName || undefined,
        role: 'company',
        routingOrder: 2,
      },
    ],
    metadata: {
      linkId: decision.write.link.id,
      subjectKind: parsed.values.subjectKind,
      subjectId: parsed.values.subjectId,
      templateId: parsed.values.templateId,
      generation: String(decision.write.link.generation),
    },
  })
  if (!created.ok || !created.envelopeId) {
    return {
      ok: false,
      error:
        created.error || 'Signature provider did not return an envelope id.',
    }
  }

  const link: DocumentLinkRecord = {
    ...decision.write.link,
    mediaId: parsed.values.mediaId,
    status: 'sent',
    providerId: (created.provider || info.provider || '').trim(),
    envelopeId: created.envelopeId,
  }
  if (!companyContractNewSendStartedQes(link)) {
    return {
      ok: false,
      error: 'A new company-contract send cannot start the drawn-image path.',
    }
  }
  await persistLink(
    decision.write.kind === 'insert' ? 'insert' : 'update',
    link,
  )
  return { ok: true, link }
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
  providerOverride?: SignatureProvider,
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

  if (!decision.viaPort) {
    await persistLink('update', decision.write.link)
    return { ok: true, link: decision.write.link }
  }

  if (!current || !companyContractLinkIsQes(current)) {
    return { ok: false, error: 'Company contract link not found.' }
  }

  const provider =
    providerOverride ?? getSignatureProvider(current.providerId || undefined)
  const envelopeId = current.envelopeId
  const status = await provider.getStatus(envelopeId)
  if (!status.ok || status.status !== 'signed') {
    return {
      ok: false,
      error: status.error || 'Company QES countersign is not complete.',
    }
  }

  const downloaded = await provider.downloadSignedPdf(envelopeId)
  if (!downloaded.ok || !downloaded.bytes) {
    return {
      ok: false,
      error: downloaded.error || 'Could not download signed PDF.',
    }
  }

  const mediaId = await writeSignedPdfToMedia({
    bytes: downloaded.bytes,
    title: current.title || 'Signed document',
    filename: downloaded.filename || `${envelopeId}-signed.pdf`,
  })
  const link: DocumentLinkRecord = {
    ...decision.write.link,
    status: 'signed',
    mediaId,
  }
  await persistLink('update', link)
  return { ok: true, link }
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
