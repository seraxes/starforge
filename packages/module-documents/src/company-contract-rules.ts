/**
 * Company contract rules (pure). Store and in-memory bag call these.
 * Does not read Forms or Onboarding tables — caller passes submissionId,
 * address, and ev_id. Does not import db. A new send requires a QES-capable
 * Core signature provider; the store / bag call that port.
 */

import { isDocumentSubjectKind, type DocumentSubjectKind } from './links-rules'
import type { DocumentLinkRecord } from './links'
import { emptyCompanyContractLinkFields } from './links'

export type SendCompanyContractInput = {
  subjectKind: string
  subjectId: string
  templateId: string
  mediaId: string
  title?: string
  submissionId: string
  address: string
  evId: string
  createdBy: string
  signerEmail: string
  signerName?: string
  /** Company countersigner email for the second QES signer. */
  companySignerEmail?: string
  companySignerName?: string
}

export type ParsedSendCompanyContract = {
  subjectKind: DocumentSubjectKind
  subjectId: string
  templateId: string
  mediaId: string
  title: string
  submissionId: string
  address: string
  evId: string
  createdBy: string
  signerEmail: string
  signerName: string
  companySignerEmail: string
  companySignerName: string
}

export type SignCompanyContractInput = {
  subjectKind: string
  subjectId: string
  templateId: string
  signatureMediaId: string
  accept: boolean
  signerUserId: string
  /** When set and different from the sent row’s template, insert a waiting row. */
  activeTemplateId?: string
}

export type ParsedSignCompanyContract = {
  subjectKind: DocumentSubjectKind
  subjectId: string
  templateId: string
  signatureMediaId: string
  accept: true
  signerUserId: string
  activeTemplateId: string
}

export type CountersignCompanyContractInput = {
  subjectKind: string
  subjectId: string
  templateId: string
  countersignerUserId: string
  /** Drawn-image path only. A QES row refuses a signature Media id. */
  signatureMediaId?: string
  /** App admin or admin.documents edit (decideDocumentsStaffEdit). */
  hasDocumentsGrant: boolean
}

export type ParsedCountersignCompanyContract = {
  subjectKind: DocumentSubjectKind
  subjectId: string
  templateId: string
  countersignerUserId: string
  signatureMediaId: string
}

export type VoidCompanyContractInput = {
  subjectKind: string
  subjectId: string
  templateId: string
}

export type ParsedVoidCompanyContract = {
  subjectKind: DocumentSubjectKind
  subjectId: string
  templateId: string
}

export type CompanyContractWrite =
  | { kind: 'upsert'; link: DocumentLinkRecord }
  | { kind: 'insert'; link: DocumentLinkRecord }
  | { kind: 'update'; link: DocumentLinkRecord }

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

/**
 * Validate send. No submission id → refuse (caller writes nothing).
 */
export function validateSendCompanyContract(
  input: SendCompanyContractInput,
):
  | { ok: true; values: ParsedSendCompanyContract }
  | { ok: false; error: string } {
  const subjectKind = asTrimmed(input.subjectKind)
  if (!isDocumentSubjectKind(subjectKind)) {
    return { ok: false, error: 'Unknown document subject kind.' }
  }

  const subjectId = asTrimmed(input.subjectId)
  if (!subjectId) return { ok: false, error: 'Subject id is required.' }

  const templateId = asTrimmed(input.templateId)
  if (!templateId) return { ok: false, error: 'Template id is required.' }

  const submissionId = asTrimmed(input.submissionId)
  if (!submissionId) {
    return { ok: false, error: 'Submission id is required.' }
  }

  const mediaId = asTrimmed(input.mediaId)
  if (!mediaId) return { ok: false, error: 'Media id is required.' }

  const signerEmail = asTrimmed(input.signerEmail)
  if (!signerEmail || !signerEmail.includes('@')) {
    return { ok: false, error: 'Signer email is required.' }
  }

  return {
    ok: true,
    values: {
      subjectKind,
      subjectId,
      templateId,
      mediaId,
      title: asTrimmed(input.title),
      submissionId,
      address: asTrimmed(input.address),
      evId: asTrimmed(input.evId),
      createdBy: asTrimmed(input.createdBy),
      signerEmail,
      signerName: asTrimmed(input.signerName),
      companySignerEmail: asTrimmed(input.companySignerEmail),
      companySignerName: asTrimmed(input.companySignerName),
    },
  }
}

/**
 * A company-contract row with an envelope id is on the QES path.
 * No envelope id means the slice-6 drawn-image path.
 */
export function companyContractLinkIsQes(
  link: Pick<DocumentLinkRecord, 'submissionId' | 'envelopeId'> | null,
): boolean {
  if (!link) return false
  return Boolean(link.submissionId.trim() && link.envelopeId.trim())
}

/**
 * A company-contract row already on the slice-6 drawn-image path.
 * A new send cannot start this path.
 */
export function companyContractLinkUsesDrawnImage(
  link: Pick<DocumentLinkRecord, 'submissionId' | 'envelopeId'> | null,
): boolean {
  if (!link) return false
  return Boolean(link.submissionId.trim()) && !companyContractLinkIsQes(link)
}

/**
 * A new company-contract send must leave a QES envelope on the row.
 * Empty envelope id would start the drawn-image path and is refused.
 */
export function companyContractNewSendStartedQes(
  link: Pick<DocumentLinkRecord, 'submissionId' | 'envelopeId'> | null,
): boolean {
  return companyContractLinkIsQes(link)
}

/**
 * Webhook status written on the link. Courier QES complete on a sent
 * company-contract row becomes `review`. Company QES complete on `review`
 * becomes `signed`.
 */
export function resolveSignatureWebhookLinkStatus(
  link: DocumentLinkRecord,
  webhookStatus: string,
): string {
  if (companyContractLinkIsQes(link) && webhookStatus === 'signed') {
    if (link.status === 'signed' || link.status === 'void') return link.status
    if (link.status === 'review') return 'signed'
    return 'review'
  }
  return webhookStatus
}

/**
 * Courier QES complete stores the signed PDF while the row is still sent.
 * Company QES complete stores the fully signed PDF while the row is `review`.
 */
export function signatureWebhookStoresSignedPdf(
  link: DocumentLinkRecord,
  webhookStatus: string,
): boolean {
  if (webhookStatus !== 'signed') return false
  if (companyContractLinkIsQes(link)) {
    return link.status === 'sent' || link.status === 'review'
  }
  return true
}

/**
 * A sent / review / signed / waiting row is already pinned. Re-send refreshes
 * metadata and does not open a new QES envelope.
 */
export function companyContractSendIsPinned(
  current: DocumentLinkRecord | null,
): boolean {
  if (!current) return false
  return (
    current.status === 'sent' ||
    current.status === 'review' ||
    current.status === 'signed' ||
    current.status === 'waiting'
  )
}

/**
 * Fail-closed QES gate for a new company-contract send.
 * Missing, not ready, or not QES-capable refuses.
 */
export function companyContractProviderIsQesReady(info: {
  qesCapable?: boolean
  ready?: boolean
}): boolean {
  return info.qesCapable === true && info.ready === true
}

/**
 * Decide send write. Pins mediaId on first send. A later send with a newer
 * mediaId does not replace the pinned file while status is sent / review /
 * signed / waiting. Void rows stay; next send is a new generation.
 */
export function decideSendCompanyContract(
  current: DocumentLinkRecord | null,
  values: ParsedSendCompanyContract,
  opts?: { now?: Date; newId?: () => string },
):
  | { ok: true; write: CompanyContractWrite }
  | { ok: false; error: string } {
  const now = opts?.now ?? new Date()

  if (current) {
    if (current.status === 'void') {
      const nextGen = current.generation + 1
      return {
        ok: true,
        write: {
          kind: 'insert',
          link: {
            id: (opts?.newId ?? (() => `dlink_${Date.now()}`))(),
            subjectKind: values.subjectKind,
            subjectId: values.subjectId,
            templateId: values.templateId,
            mediaId: values.mediaId,
            title: values.title || current.title,
            status: 'sent',
            providerId: '',
            envelopeId: '',
            generation: nextGen,
            ...emptyCompanyContractLinkFields(),
            submissionId: values.submissionId,
            address: values.address,
            evId: values.evId,
            createdAt: now,
            createdBy: values.createdBy || current.createdBy,
          },
        },
      }
    }

    if (
      current.status === 'sent' ||
      current.status === 'review' ||
      current.status === 'signed' ||
      current.status === 'waiting'
    ) {
      // Pin: keep the mediaId that was sent. Still refresh address / ev_id /
      // submission when the caller re-sends metadata.
      return {
        ok: true,
        write: {
          kind: 'update',
          link: {
            ...current,
            title: values.title || current.title,
            submissionId: values.submissionId,
            address: values.address,
            evId: values.evId,
            createdBy: values.createdBy || current.createdBy,
          },
        },
      }
    }

    return {
      ok: true,
      write: {
        kind: 'update',
        link: {
          ...current,
          mediaId: values.mediaId,
          title: values.title || current.title,
          status: 'sent',
          submissionId: values.submissionId,
          address: values.address,
          evId: values.evId,
          createdBy: values.createdBy || current.createdBy,
        },
      },
    }
  }

  return {
    ok: true,
    write: {
      kind: 'insert',
      link: {
        id: (opts?.newId ?? (() => `dlink_${Date.now()}`))(),
        subjectKind: values.subjectKind,
        subjectId: values.subjectId,
        templateId: values.templateId,
        mediaId: values.mediaId,
        title: values.title,
        status: 'sent',
        providerId: '',
        envelopeId: '',
        generation: 1,
        ...emptyCompanyContractLinkFields(),
        submissionId: values.submissionId,
        address: values.address,
        evId: values.evId,
        createdAt: now,
        createdBy: values.createdBy,
      },
    },
  }
}

/**
 * Validate sign. Missing signature image or accept → refuse.
 */
export function validateSignCompanyContract(
  input: SignCompanyContractInput,
):
  | { ok: true; values: ParsedSignCompanyContract }
  | { ok: false; error: string } {
  const subjectKind = asTrimmed(input.subjectKind)
  if (!isDocumentSubjectKind(subjectKind)) {
    return { ok: false, error: 'Unknown document subject kind.' }
  }

  const subjectId = asTrimmed(input.subjectId)
  if (!subjectId) return { ok: false, error: 'Subject id is required.' }

  const templateId = asTrimmed(input.templateId)
  if (!templateId) return { ok: false, error: 'Template id is required.' }

  const signatureMediaId = asTrimmed(input.signatureMediaId)
  if (!signatureMediaId) {
    return { ok: false, error: 'Signature image is required.' }
  }

  if (!input.accept) {
    return { ok: false, error: 'Accept is required.' }
  }

  const signerUserId = asTrimmed(input.signerUserId)
  if (!signerUserId) return { ok: false, error: 'Signer user id is required.' }

  return {
    ok: true,
    values: {
      subjectKind,
      subjectId,
      templateId,
      signatureMediaId,
      accept: true,
      signerUserId,
      activeTemplateId: asTrimmed(input.activeTemplateId),
    },
  }
}

/**
 * Decide sign writes. Status → review. Pins the sent mediaId.
 * When activeTemplateId differs from the sent template, inserts a waiting
 * row for that newer template (does not change the first mediaId).
 */
export function decideSignCompanyContract(
  current: DocumentLinkRecord | null,
  values: ParsedSignCompanyContract,
  opts?: { now?: Date; newId?: () => string },
):
  | {
      ok: true
      writes: CompanyContractWrite[]
      signed: DocumentLinkRecord
      waiting: DocumentLinkRecord | null
    }
  | { ok: false; error: string } {
  if (!current) {
    return { ok: false, error: 'Company contract link not found.' }
  }
  if (companyContractLinkIsQes(current)) {
    return {
      ok: false,
      error: 'A QES company contract does not accept a drawn signature image.',
    }
  }
  if (!companyContractLinkUsesDrawnImage(current)) {
    return {
      ok: false,
      error: 'This company contract is not on the drawn-image path.',
    }
  }
  if (current.status !== 'sent') {
    return { ok: false, error: 'Company contract is not awaiting signature.' }
  }

  const signed: DocumentLinkRecord = {
    ...current,
    status: 'review',
    signerUserId: values.signerUserId,
    signerSignatureMediaId: values.signatureMediaId,
  }

  const writes: CompanyContractWrite[] = [{ kind: 'update', link: signed }]
  let waiting: DocumentLinkRecord | null = null

  const active = values.activeTemplateId
  if (active && active !== current.templateId) {
    const now = opts?.now ?? new Date()
    waiting = {
      id: (opts?.newId ?? (() => `dlink_${Date.now()}`))(),
      subjectKind: current.subjectKind,
      subjectId: current.subjectId,
      templateId: active,
      mediaId: '',
      title: current.title,
      status: 'waiting',
      providerId: '',
      envelopeId: '',
      generation: 1,
      ...emptyCompanyContractLinkFields(),
      submissionId: current.submissionId,
      address: current.address,
      evId: current.evId,
      createdAt: now,
      createdBy: values.signerUserId,
    }
    writes.push({ kind: 'insert', link: waiting })
  }

  return { ok: true, writes, signed, waiting }
}

/**
 * Validate countersign. Grant is required at parse time. A drawn-image
 * signature id is required later for rows already on that path. Same-user
 * refusal is decided against the signed row.
 */
export function validateCountersignCompanyContract(
  input: CountersignCompanyContractInput,
):
  | { ok: true; values: ParsedCountersignCompanyContract }
  | { ok: false; error: string } {
  const subjectKind = asTrimmed(input.subjectKind)
  if (!isDocumentSubjectKind(subjectKind)) {
    return { ok: false, error: 'Unknown document subject kind.' }
  }

  const subjectId = asTrimmed(input.subjectId)
  if (!subjectId) return { ok: false, error: 'Subject id is required.' }

  const templateId = asTrimmed(input.templateId)
  if (!templateId) return { ok: false, error: 'Template id is required.' }

  if (!input.hasDocumentsGrant) {
    return { ok: false, error: 'Documents grant is required to countersign.' }
  }

  const countersignerUserId = asTrimmed(input.countersignerUserId)
  if (!countersignerUserId) {
    return { ok: false, error: 'Countersigner user id is required.' }
  }

  return {
    ok: true,
    values: {
      subjectKind,
      subjectId,
      templateId,
      countersignerUserId,
      signatureMediaId: asTrimmed(input.signatureMediaId),
    },
  }
}

/**
 * Decide countersign. Signing user is refused even with the documents grant.
 * A QES row refuses a drawn image; the store then completes through the
 * Core signature port. Drawn-image rows still need a signature Media id.
 */
export function decideCountersignCompanyContract(
  current: DocumentLinkRecord | null,
  values: ParsedCountersignCompanyContract,
):
  | { ok: true; write: CompanyContractWrite; viaPort: boolean }
  | { ok: false; error: string } {
  if (!current) {
    return { ok: false, error: 'Company contract link not found.' }
  }
  if (current.status !== 'review') {
    return { ok: false, error: 'Company contract is not awaiting countersign.' }
  }
  if (
    current.signerUserId &&
    values.countersignerUserId === current.signerUserId
  ) {
    return {
      ok: false,
      error: 'The signing user cannot countersign this contract.',
    }
  }

  if (companyContractLinkIsQes(current)) {
    if (values.signatureMediaId) {
      return {
        ok: false,
        error: 'A QES company contract does not accept a drawn signature image.',
      }
    }
    return {
      ok: true,
      viaPort: true,
      write: {
        kind: 'update',
        link: {
          ...current,
          countersignerUserId: values.countersignerUserId,
        },
      },
    }
  }

  if (!companyContractLinkUsesDrawnImage(current)) {
    return {
      ok: false,
      error: 'This company contract is not on the drawn-image path.',
    }
  }

  if (!values.signatureMediaId) {
    return { ok: false, error: 'Countersignature image is required.' }
  }

  return {
    ok: true,
    viaPort: false,
    write: {
      kind: 'update',
      link: {
        ...current,
        status: 'signed',
        countersignerUserId: values.countersignerUserId,
        countersignerSignatureMediaId: values.signatureMediaId,
      },
    },
  }
}

export function validateVoidCompanyContract(
  input: VoidCompanyContractInput,
):
  | { ok: true; values: ParsedVoidCompanyContract }
  | { ok: false; error: string } {
  const subjectKind = asTrimmed(input.subjectKind)
  if (!isDocumentSubjectKind(subjectKind)) {
    return { ok: false, error: 'Unknown document subject kind.' }
  }

  const subjectId = asTrimmed(input.subjectId)
  if (!subjectId) return { ok: false, error: 'Subject id is required.' }

  const templateId = asTrimmed(input.templateId)
  if (!templateId) return { ok: false, error: 'Template id is required.' }

  return { ok: true, values: { subjectKind, subjectId, templateId } }
}

/** Void keeps the row. Does not delete. */
export function decideVoidCompanyContract(
  current: DocumentLinkRecord | null,
):
  | { ok: true; write: CompanyContractWrite }
  | { ok: false; error: string } {
  if (!current) {
    return { ok: false, error: 'Company contract link not found.' }
  }
  if (current.status === 'void') {
    return { ok: true, write: { kind: 'update', link: current } }
  }
  return {
    ok: true,
    write: {
      kind: 'update',
      link: { ...current, status: 'void' },
    },
  }
}
