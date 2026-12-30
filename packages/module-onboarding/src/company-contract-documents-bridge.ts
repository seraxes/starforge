/**
 * Onboarding caller slice 1 — person-card company-contract send ↔ product:documents.
 *
 * Documents on → sendCompanyContract via documents-api-server door.
 * Documents off, or door disabled (authz) → leave the contract slot unchanged.
 * Does not import db. Does not read Documents tables.
 */

export const ONBOARDING_COMPANY_CONTRACT_SUBJECT_KIND = 'onboarding' as const
export const ONBOARDING_COMPANY_CONTRACT_DEFAULT_TEMPLATE_ID =
  'company-contract-v1' as const

export type PersonCardContractSlotSnapshot = {
  mediaId: string
  validUntil: string
}

export type PersonCardCompanyContractSendInput = {
  userId: string
  templateId: string
  mediaId: string
  title?: string
  submissionId: string
  address: string
  evId: string
  createdBy: string
  signerEmail: string
  signerName?: string
  companySignerEmail?: string
  companySignerName?: string
  authorized: boolean
}

/** Shape passed to `@/modules/documents/api.server` sendCompanyContract. */
export type CompanyContractSendDoorInput = {
  subjectKind: typeof ONBOARDING_COMPANY_CONTRACT_SUBJECT_KIND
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
  companySignerEmail?: string
  companySignerName?: string
  authorized: boolean
}

/** Shape of `@/modules/documents/api.server` sendCompanyContract door result. */
export type CompanyContractSendDoorResult =
  | {
      ok: true
      value:
        | { ok: true; link: { envelopeId?: string; status?: string } }
        | { ok: false; error: string }
    }
  | { ok: false; reason: 'disabled' }

export type ResolvePersonCardCompanyContractSendResult =
  | {
      action: 'sent'
      slot: PersonCardContractSlotSnapshot
      envelopeId: string
      status: string
    }
  | {
      action: 'leave_unchanged'
      slot: PersonCardContractSlotSnapshot
      error: string
    }

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function copySlot(
  slot: PersonCardContractSlotSnapshot,
): PersonCardContractSlotSnapshot {
  return {
    mediaId: asTrimmed(slot.mediaId),
    validUntil: asTrimmed(slot.validUntil),
  }
}

/** Build the Documents door payload. Caller already has these fields. */
export function buildPersonCardCompanyContractSendDoorInput(
  input: PersonCardCompanyContractSendInput,
): CompanyContractSendDoorInput {
  return {
    subjectKind: ONBOARDING_COMPANY_CONTRACT_SUBJECT_KIND,
    subjectId: asTrimmed(input.userId),
    templateId:
      asTrimmed(input.templateId) ||
      ONBOARDING_COMPANY_CONTRACT_DEFAULT_TEMPLATE_ID,
    mediaId: asTrimmed(input.mediaId),
    title: asTrimmed(input.title) || 'Company contract',
    submissionId: asTrimmed(input.submissionId),
    address: asTrimmed(input.address),
    evId: asTrimmed(input.evId),
    createdBy: asTrimmed(input.createdBy),
    signerEmail: asTrimmed(input.signerEmail),
    signerName: asTrimmed(input.signerName),
    companySignerEmail: asTrimmed(input.companySignerEmail),
    companySignerName: asTrimmed(input.companySignerName),
    authorized: input.authorized === true,
  }
}

/**
 * Pick Documents send vs leave the contract slot alone.
 * Caller supplies the Documents door. This slice does not write the slot.
 */
export async function resolvePersonCardCompanyContractSend(
  gates: { documentsEnabled: boolean },
  input: PersonCardCompanyContractSendInput,
  slot: PersonCardContractSlotSnapshot,
  deps: {
    sendViaDocuments: (
      args: CompanyContractSendDoorInput,
    ) => Promise<CompanyContractSendDoorResult>
  },
): Promise<ResolvePersonCardCompanyContractSendResult> {
  const unchanged = copySlot(slot)

  if (!gates.documentsEnabled) {
    return {
      action: 'leave_unchanged',
      slot: unchanged,
      error: 'Documents is disabled. The contract slot is unchanged.',
    }
  }

  const door = await deps.sendViaDocuments(
    buildPersonCardCompanyContractSendDoorInput(input),
  )

  if (!door.ok) {
    return {
      action: 'leave_unchanged',
      slot: unchanged,
      error:
        'Documents is disabled, or this send is not allowed. The contract slot is unchanged.',
    }
  }
  if (!door.value.ok) {
    return {
      action: 'leave_unchanged',
      slot: unchanged,
      error: door.value.error,
    }
  }

  return {
    action: 'sent',
    slot: unchanged,
    envelopeId: asTrimmed(door.value.link.envelopeId),
    status: asTrimmed(door.value.link.status),
  }
}
