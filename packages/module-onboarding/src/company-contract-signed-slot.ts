/**
 * Onboarding caller slice 3 — after signed, store the returned mediaId on the
 * contract slot. validUntil stays on that slot.
 *
 * Documents on → listDocumentLinks via documents-api-server door.
 * Documents off, door disabled, or a contract that is not signed → leave the
 * slot mediaId unchanged. validUntil stays on that slot.
 * Does not import db. Does not read Documents tables.
 */

export const ONBOARDING_SIGNED_CONTRACT_SUBJECT_KINDS = [
  'onboarding',
  'user',
] as const

export type PersonCardContractSlotSnapshot = {
  mediaId: string
  validUntil: string
}

export type SignedContractDocumentLink = {
  subjectKind: string
  subjectId: string
  mediaId: string
  title: string
  status: string
  submissionId: string
  generation: number
  createdAt: Date | string | number | null
}

/** Shape of `@/modules/documents/api.server` listDocumentLinks door result. */
export type SignedContractListDoorResult =
  | { ok: true; value: SignedContractDocumentLink[] }
  | { ok: false; reason: 'disabled' }

export type ResolvePersonCardSignedContractSlotResult =
  | {
      action: 'store'
      slot: PersonCardContractSlotSnapshot
      signedMediaId: string
    }
  | {
      action: 'leave_unchanged'
      slot: PersonCardContractSlotSnapshot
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

function toTime(raw: Date | string | number | null | undefined): number {
  if (raw instanceof Date) return raw.getTime()
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  if (typeof raw === 'string' && raw.trim()) {
    const t = Date.parse(raw)
    return Number.isFinite(t) ? t : 0
  }
  return 0
}

/**
 * Current company-contract link for this person.
 * A company contract pins a submission id. Training-report links stay out.
 */
export function pickCurrentCompanyContractLink(
  links: ReadonlyArray<Partial<SignedContractDocumentLink> | null | undefined>,
): SignedContractDocumentLink | null {
  const candidates: SignedContractDocumentLink[] = []
  for (const row of links) {
    if (!row) continue
    const submissionId = asTrimmed(row.submissionId)
    const mediaId = asTrimmed(row.mediaId)
    if (!submissionId || !mediaId) continue
    candidates.push({
      subjectKind: asTrimmed(row.subjectKind),
      subjectId: asTrimmed(row.subjectId),
      mediaId,
      title: asTrimmed(row.title) || 'Company contract',
      status: asTrimmed(row.status),
      submissionId,
      generation: Number(row.generation ?? 1) || 1,
      createdAt: row.createdAt ?? null,
    })
  }
  if (candidates.length === 0) return null

  candidates.sort((a, b) => {
    if (b.generation !== a.generation) return b.generation - a.generation
    return toTime(b.createdAt) - toTime(a.createdAt)
  })

  return candidates[0] ?? null
}

/** Signed company-contract mediaId, or empty when the current link is not signed. */
export function pickSignedCompanyContractMediaId(
  links: ReadonlyArray<Partial<SignedContractDocumentLink> | null | undefined>,
): string {
  const current = pickCurrentCompanyContractLink(links)
  if (!current || current.status !== 'signed') return ''
  return current.mediaId
}

/**
 * After signed, the contract slot mediaId is the returned signed mediaId.
 * validUntil stays on that slot. Documents off, disabled, or not signed
 * leaves the slot mediaId unchanged.
 */
export async function resolvePersonCardSignedContractSlot(
  gates: { documentsEnabled: boolean },
  slot: PersonCardContractSlotSnapshot,
  deps: {
    listViaDocuments: () => Promise<SignedContractListDoorResult>
  },
): Promise<ResolvePersonCardSignedContractSlotResult> {
  const unchanged = copySlot(slot)

  if (!gates.documentsEnabled) {
    return { action: 'leave_unchanged', slot: unchanged }
  }

  const door = await deps.listViaDocuments()
  if (!door.ok) {
    return { action: 'leave_unchanged', slot: unchanged }
  }

  const signedMediaId = pickSignedCompanyContractMediaId(door.value)
  if (!signedMediaId) {
    return { action: 'leave_unchanged', slot: unchanged }
  }

  return {
    action: 'store',
    slot: {
      mediaId: signedMediaId,
      validUntil: unchanged.validUntil,
    },
    signedMediaId,
  }
}
