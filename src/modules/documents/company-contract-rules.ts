/**
 * Company contract rules (pure). Store and in-memory bag call these.
 * Does not read Forms or Onboarding tables — caller passes submissionId,
 * address, and ev_id. Does not call the DocuSign / Core signature port.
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
  signatureMediaId: string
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
    },
  }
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
 * Validate countersign. Grant and signature id required at parse time;
 * same-user refusal is decided against the signed row.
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

  const signatureMediaId = asTrimmed(input.signatureMediaId)
  if (!signatureMediaId) {
    return { ok: false, error: 'Countersignature image is required.' }
  }

  return {
    ok: true,
    values: {
      subjectKind,
      subjectId,
      templateId,
      countersignerUserId,
      signatureMediaId,
    },
  }
}

/**
 * Decide countersign. Signing user is refused even with the documents grant.
 */
export function decideCountersignCompanyContract(
  current: DocumentLinkRecord | null,
  values: ParsedCountersignCompanyContract,
):
  | { ok: true; write: CompanyContractWrite }
  | { ok: false; error: string } {
  if (!current) {
    return { ok: false, error: 'Company contract link not found.' }
  }
  if (current.status !== 'review') {
    return { ok: false, error: 'Company contract is not awaiting countersign.' }
  }
  if (values.countersignerUserId === current.signerUserId) {
    return {
      ok: false,
      error: 'The signing user cannot countersign this contract.',
    }
  }

  return {
    ok: true,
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
