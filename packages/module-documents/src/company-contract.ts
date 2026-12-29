/**
 * Company contract (decision + in-memory bag for unit tests).
 * A new send calls the Core signature port and requires a QES-capable provider.
 * Pack off or authz failure → door returns disabled and never writes.
 */

import { randomUUID } from 'node:crypto'

import type { SignatureProvider } from '@/core/signatures/types'

import { runDocumentsDoor, type DocumentsDoorResult } from './door'
import {
  normalizeDocumentLinkRecord,
  type CompanyContractLinkFields,
  type DocumentLinkRecord,
  type DocumentLinksBag,
} from './links'
import type { DocumentMediaFiles, DocumentMediaWriter } from './render'
import {
  applyDocumentSignatureWebhookThroughDoor,
  type ApplyDocumentSignatureWebhookResult,
  type DocumentPdfReader,
  type DocumentSigningBag,
} from './signing'
import type { ApplyDocumentSignatureWebhookInput } from './signing-rules'
import {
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

export type CompanyContractSendDeps = {
  provider: SignatureProvider
  pdfReader: DocumentPdfReader
}

export type CompanyContractCountersignDeps = {
  provider: SignatureProvider
  mediaWriter: DocumentMediaWriter
}

export type CompanyContractResult =
  | { ok: true; link: DocumentLinkRecord; waiting?: DocumentLinkRecord | null }
  | { ok: false; error: string }

function newLinkId(): string {
  return `dlink_${randomUUID().replace(/-/g, '')}`
}

function findLinkByTemplate(
  bag: DocumentLinksBag,
  subjectKind: string,
  subjectId: string,
  templateId: string,
): DocumentLinkRecord | null {
  let best: DocumentLinkRecord | null = null
  for (const row of bag.links.values()) {
    if (
      row.subjectKind !== subjectKind ||
      row.subjectId !== subjectId ||
      row.templateId !== templateId
    ) {
      continue
    }
    if (!best || row.generation > best.generation) best = row
  }
  return best
}

function applyWrite(
  bag: DocumentLinksBag,
  write: { kind: string; link: DocumentLinkRecord },
) {
  bag.links.set(write.link.id, write.link)
}

/**
 * Send: pin mediaId, status sent, store address / ev_id / submissionId.
 * A new row calls the Core signature port. Missing QES writes nothing.
 */
export async function applySendCompanyContract(
  bag: DocumentLinksBag,
  input: SendCompanyContractInput,
  deps: CompanyContractSendDeps,
  opts?: { now?: Date; newId?: () => string },
): Promise<CompanyContractResult> {
  const parsed = validateSendCompanyContract(input)
  if (!parsed.ok) return parsed

  const current = findLinkByTemplate(
    bag,
    parsed.values.subjectKind,
    parsed.values.subjectId,
    parsed.values.templateId,
  )
  const decision = decideSendCompanyContract(current, parsed.values, {
    now: opts?.now,
    newId: opts?.newId ?? newLinkId,
  })
  if (!decision.ok) return decision

  if (companyContractSendIsPinned(current)) {
    applyWrite(bag, decision.write)
    return { ok: true, link: decision.write.link }
  }

  const info = deps.provider.info()
  if (!companyContractProviderIsQesReady(info)) {
    return {
      ok: false,
      error: 'A QES-capable signature provider is required.',
    }
  }

  const bytes = await deps.pdfReader.read(parsed.values.mediaId)
  if (!bytes) {
    return { ok: false, error: 'Could not read document PDF bytes.' }
  }

  const companySignerEmail =
    parsed.values.companySignerEmail || parsed.values.signerEmail
  const created = await deps.provider.createEnvelope({
    idempotencyKey: `${decision.write.link.id}:${decision.write.link.generation}`,
    emailSubject: parsed.values.title || parsed.values.templateId,
    signerEmail: parsed.values.signerEmail,
    signerName: parsed.values.signerName || undefined,
    documentBytes: bytes,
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
  applyWrite(bag, { ...decision.write, link })
  return { ok: true, link }
}

/** Sign: status review + optional waiting row for a newer active template. */
export function applySignCompanyContract(
  bag: DocumentLinksBag,
  input: SignCompanyContractInput,
  opts?: { now?: Date; newId?: () => string },
): CompanyContractResult {
  const parsed = validateSignCompanyContract(input)
  if (!parsed.ok) return parsed

  const current = findLinkByTemplate(
    bag,
    parsed.values.subjectKind,
    parsed.values.subjectId,
    parsed.values.templateId,
  )
  const decision = decideSignCompanyContract(current, parsed.values, {
    now: opts?.now,
    newId: opts?.newId ?? newLinkId,
  })
  if (!decision.ok) return decision
  for (const write of decision.writes) applyWrite(bag, write)
  return { ok: true, link: decision.signed, waiting: decision.waiting }
}

/**
 * Countersign by a different user with the documents grant.
 * A QES row completes through the Core signature port and stores the
 * signed PDF mediaId. Drawn-image rows still take a signature Media id.
 */
export async function applyCountersignCompanyContract(
  bag: DocumentLinksBag,
  input: CountersignCompanyContractInput,
  deps?: CompanyContractCountersignDeps,
): Promise<CompanyContractResult> {
  const parsed = validateCountersignCompanyContract(input)
  if (!parsed.ok) return parsed

  const current = findLinkByTemplate(
    bag,
    parsed.values.subjectKind,
    parsed.values.subjectId,
    parsed.values.templateId,
  )
  const decision = decideCountersignCompanyContract(current, parsed.values)
  if (!decision.ok) return decision

  if (!decision.viaPort) {
    applyWrite(bag, decision.write)
    return { ok: true, link: decision.write.link }
  }

  if (!deps) {
    return { ok: false, error: 'A QES-capable signature provider is required.' }
  }

  const envelopeId = decision.write.link.envelopeId
  const status = await deps.provider.getStatus(envelopeId)
  if (!status.ok || status.status !== 'signed') {
    return {
      ok: false,
      error: status.error || 'Company QES countersign is not complete.',
    }
  }

  const downloaded = await deps.provider.downloadSignedPdf(envelopeId)
  if (!downloaded.ok || !downloaded.bytes) {
    return {
      ok: false,
      error: downloaded.error || 'Could not download signed PDF.',
    }
  }

  const mediaId = await deps.mediaWriter.write(downloaded.bytes, {
    title: decision.write.link.title || 'Signed document',
    filename: downloaded.filename || `${envelopeId}-signed.pdf`,
  })
  const link: DocumentLinkRecord = {
    ...decision.write.link,
    status: 'signed',
    mediaId,
  }
  applyWrite(bag, { kind: 'update', link })
  return { ok: true, link }
}

/** Void keeps the row. */
export function applyVoidCompanyContract(
  bag: DocumentLinksBag,
  input: VoidCompanyContractInput,
): CompanyContractResult {
  const parsed = validateVoidCompanyContract(input)
  if (!parsed.ok) return parsed

  const current = findLinkByTemplate(
    bag,
    parsed.values.subjectKind,
    parsed.values.subjectId,
    parsed.values.templateId,
  )
  const decision = decideVoidCompanyContract(current)
  if (!decision.ok) return decision
  applyWrite(bag, decision.write)
  return { ok: true, link: decision.write.link }
}

export async function sendCompanyContractThroughDoor(
  isEnabled: boolean | (() => boolean | Promise<boolean>),
  authorized: boolean,
  bag: DocumentLinksBag,
  input: SendCompanyContractInput,
  deps: CompanyContractSendDeps,
  opts?: { now?: Date; newId?: () => string },
): Promise<DocumentsDoorResult<CompanyContractResult>> {
  return runDocumentsDoor(
    async () => {
      const enabled = typeof isEnabled === 'function' ? await isEnabled() : isEnabled
      return enabled && authorized
    },
    () => applySendCompanyContract(bag, input, deps, opts),
  )
}

export async function signCompanyContractThroughDoor(
  isEnabled: boolean | (() => boolean | Promise<boolean>),
  authorized: boolean,
  bag: DocumentLinksBag,
  input: SignCompanyContractInput,
  opts?: { now?: Date; newId?: () => string },
): Promise<DocumentsDoorResult<CompanyContractResult>> {
  return runDocumentsDoor(
    async () => {
      const enabled = typeof isEnabled === 'function' ? await isEnabled() : isEnabled
      return enabled && authorized
    },
    () => applySignCompanyContract(bag, input, opts),
  )
}

export async function countersignCompanyContractThroughDoor(
  isEnabled: boolean | (() => boolean | Promise<boolean>),
  authorized: boolean,
  bag: DocumentLinksBag,
  input: CountersignCompanyContractInput,
  deps?: CompanyContractCountersignDeps,
): Promise<DocumentsDoorResult<CompanyContractResult>> {
  return runDocumentsDoor(
    async () => {
      const enabled = typeof isEnabled === 'function' ? await isEnabled() : isEnabled
      return enabled && authorized
    },
    () => applyCountersignCompanyContract(bag, input, deps),
  )
}

export async function voidCompanyContractThroughDoor(
  isEnabled: boolean | (() => boolean | Promise<boolean>),
  authorized: boolean,
  bag: DocumentLinksBag,
  input: VoidCompanyContractInput,
): Promise<DocumentsDoorResult<CompanyContractResult>> {
  return runDocumentsDoor(
    async () => {
      const enabled = typeof isEnabled === 'function' ? await isEnabled() : isEnabled
      return enabled && authorized
    },
    () => applyVoidCompanyContract(bag, input),
  )
}

export function createCompanyContractMemory(opts?: {
  now?: () => Date
  newId?: () => string
  newMediaId?: () => string
  newReceiptId?: () => string
  provider?: SignatureProvider
}): {
  bag: DocumentSigningBag
  provider: SignatureProvider
  seedLink: (
    link: Omit<DocumentLinkRecord, keyof CompanyContractLinkFields> &
      Partial<CompanyContractLinkFields>,
  ) => void
  seedMedia: (mediaId: string, bytes?: Buffer) => void
  sendThroughDoor: (
    isEnabled: boolean,
    authorized: boolean,
    input: SendCompanyContractInput,
  ) => Promise<DocumentsDoorResult<CompanyContractResult>>
  signThroughDoor: (
    isEnabled: boolean,
    authorized: boolean,
    input: SignCompanyContractInput,
  ) => Promise<DocumentsDoorResult<CompanyContractResult>>
  countersignThroughDoor: (
    isEnabled: boolean,
    authorized: boolean,
    input: CountersignCompanyContractInput,
  ) => Promise<DocumentsDoorResult<CompanyContractResult>>
  voidThroughDoor: (
    isEnabled: boolean,
    authorized: boolean,
    input: VoidCompanyContractInput,
  ) => Promise<DocumentsDoorResult<CompanyContractResult>>
  webhookThroughDoor: (
    isEnabled: boolean,
    authorized: boolean,
    input: ApplyDocumentSignatureWebhookInput,
  ) => Promise<DocumentsDoorResult<ApplyDocumentSignatureWebhookResult>>
  linkCount: () => number
  mediaCount: () => number
  receiptCount: () => number
  findByTemplate: (
    subjectKind: string,
    subjectId: string,
    templateId: string,
  ) => DocumentLinkRecord | null
} {
  const bag: DocumentSigningBag = {
    links: new Map(),
    receipts: new Map(),
    media: { files: new Map() },
    unsignedBytes: new Map(),
  }
  const media: DocumentMediaFiles = bag.media
  const now = opts?.now ?? (() => new Date())
  const newId = opts?.newId ?? newLinkId
  const newMediaId =
    opts?.newMediaId ?? (() => `media_${randomUUID().replace(/-/g, '')}`)

  const pdfReader: DocumentPdfReader = {
    async read(mediaId) {
      return media.files.get(mediaId) ?? null
    },
  }

  const mediaWriter: DocumentMediaWriter = {
    async write(bytes) {
      const id = newMediaId()
      media.files.set(id, bytes)
      return id
    },
  }

  const provider: SignatureProvider =
    opts?.provider ??
    ({
      async createEnvelope(input) {
        const envelopeId = `qes_env_${input.idempotencyKey.replace(/[^a-zA-Z0-9]/g, '').slice(0, 24)}`
        return {
          ok: true,
          provider: 'qes_test',
          envelopeId,
          status: 'sent',
        }
      },
      async getStatus(envelopeId) {
        return {
          ok: true,
          provider: 'qes_test',
          envelopeId,
          status: 'signed',
        }
      },
      async downloadSignedPdf(envelopeId) {
        return {
          ok: true,
          provider: 'qes_test',
          envelopeId,
          bytes: Buffer.from(`%PDF-1.4 qes ${envelopeId}\n`, 'utf8'),
          filename: `${envelopeId}-signed.pdf`,
        }
      },
      info() {
        return {
          provider: 'qes_test',
          label: 'QES test',
          enabled: true,
          ready: true,
          qesCapable: true,
        }
      },
    } satisfies SignatureProvider)

  const sendDeps: CompanyContractSendDeps = { provider, pdfReader }

  return {
    bag,
    provider,
    seedLink: (link) => {
      bag.links.set(link.id, normalizeDocumentLinkRecord(link))
    },
    seedMedia: (mediaId, bytes) => {
      media.files.set(
        mediaId,
        bytes ?? Buffer.from(`%PDF-1.4 ${mediaId}\n`, 'utf8'),
      )
    },
    sendThroughDoor: (isEnabled, authorized, input) =>
      sendCompanyContractThroughDoor(
        isEnabled,
        authorized,
        bag,
        input,
        sendDeps,
        {
          now: now(),
          newId,
        },
      ),
    signThroughDoor: (isEnabled, authorized, input) =>
      signCompanyContractThroughDoor(isEnabled, authorized, bag, input, {
        now: now(),
        newId,
      }),
    countersignThroughDoor: (isEnabled, authorized, input) =>
      countersignCompanyContractThroughDoor(isEnabled, authorized, bag, input, {
        provider,
        mediaWriter,
      }),
    voidThroughDoor: (isEnabled, authorized, input) =>
      voidCompanyContractThroughDoor(isEnabled, authorized, bag, input),
    webhookThroughDoor: (isEnabled, authorized, input) =>
      applyDocumentSignatureWebhookThroughDoor(
        isEnabled,
        authorized,
        bag,
        input,
        { provider, mediaWriter },
        { now: now(), newReceiptId: opts?.newReceiptId },
      ),
    linkCount: () => bag.links.size,
    mediaCount: () => bag.media.files.size,
    receiptCount: () => bag.receipts.size,
    findByTemplate: (subjectKind, subjectId, templateId) =>
      findLinkByTemplate(bag, subjectKind, subjectId, templateId),
  }
}

export type {
  CountersignCompanyContractInput,
  SendCompanyContractInput,
  SignCompanyContractInput,
  VoidCompanyContractInput,
} from './company-contract-rules'
