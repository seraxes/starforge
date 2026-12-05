/**
 * Company contract (decision + in-memory bag for unit tests).
 * Does not call the Core DocuSign / signature port.
 * Pack off or authz failure → door returns disabled and never writes.
 */

import { randomUUID } from 'node:crypto'

import { runDocumentsDoor, type DocumentsDoorResult } from './door'
import {
  normalizeDocumentLinkRecord,
  type CompanyContractLinkFields,
  type DocumentLinkRecord,
  type DocumentLinksBag,
} from './links'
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

/** Send: pin mediaId, status sent, store address / ev_id / submissionId. */
export function applySendCompanyContract(
  bag: DocumentLinksBag,
  input: SendCompanyContractInput,
  opts?: { now?: Date; newId?: () => string },
): CompanyContractResult {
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
  applyWrite(bag, decision.write)
  return { ok: true, link: decision.write.link }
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

/** Countersign by a different user with the documents grant. */
export function applyCountersignCompanyContract(
  bag: DocumentLinksBag,
  input: CountersignCompanyContractInput,
): CompanyContractResult {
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
  applyWrite(bag, decision.write)
  return { ok: true, link: decision.write.link }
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
  opts?: { now?: Date; newId?: () => string },
): Promise<DocumentsDoorResult<CompanyContractResult>> {
  return runDocumentsDoor(
    async () => {
      const enabled = typeof isEnabled === 'function' ? await isEnabled() : isEnabled
      return enabled && authorized
    },
    () => applySendCompanyContract(bag, input, opts),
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
): Promise<DocumentsDoorResult<CompanyContractResult>> {
  return runDocumentsDoor(
    async () => {
      const enabled = typeof isEnabled === 'function' ? await isEnabled() : isEnabled
      return enabled && authorized
    },
    () => applyCountersignCompanyContract(bag, input),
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
}): {
  bag: DocumentLinksBag
  seedLink: (
    link: Omit<DocumentLinkRecord, keyof CompanyContractLinkFields> &
      Partial<CompanyContractLinkFields>,
  ) => void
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
  linkCount: () => number
  findByTemplate: (
    subjectKind: string,
    subjectId: string,
    templateId: string,
  ) => DocumentLinkRecord | null
} {
  const bag: DocumentLinksBag = { links: new Map() }
  const now = opts?.now ?? (() => new Date())
  const newId = opts?.newId ?? newLinkId

  return {
    bag,
    seedLink: (link) => {
      bag.links.set(link.id, normalizeDocumentLinkRecord(link))
    },
    sendThroughDoor: (isEnabled, authorized, input) =>
      sendCompanyContractThroughDoor(isEnabled, authorized, bag, input, {
        now: now(),
        newId,
      }),
    signThroughDoor: (isEnabled, authorized, input) =>
      signCompanyContractThroughDoor(isEnabled, authorized, bag, input, {
        now: now(),
        newId,
      }),
    countersignThroughDoor: (isEnabled, authorized, input) =>
      countersignCompanyContractThroughDoor(isEnabled, authorized, bag, input),
    voidThroughDoor: (isEnabled, authorized, input) =>
      voidCompanyContractThroughDoor(isEnabled, authorized, bag, input),
    linkCount: () => bag.links.size,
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
