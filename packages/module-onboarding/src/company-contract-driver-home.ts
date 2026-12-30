/**
 * Onboarding caller slice 2 — driver home company-contract link ↔ product:documents.
 *
 * Documents on → listDocumentLinks via documents-api-server door.
 * Documents off, or door disabled → leave the driver home unchanged (no contract block).
 * Does not import db. Does not read Documents tables. Does not write the contract slot.
 */

export const ONBOARDING_DRIVER_HOME_CONTRACT_SUBJECT_KINDS = [
  'onboarding',
  'user',
] as const

export const ONBOARDING_DRIVER_HOME_CONTRACT_VISIBLE_STATUSES = [
  'sent',
  'review',
  'signed',
] as const

export type DriverHomeDocumentLink = {
  subjectKind: string
  subjectId: string
  mediaId: string
  title: string
  status: string
  submissionId: string
  generation: number
  createdAt: Date | string | number | null
}

export type DriverHomeCompanyContractView = {
  title: string
  status: string
  mediaId: string
  downloadHref: string
  signedFile: boolean
}

/** Shape of `@/modules/documents/api.server` listDocumentLinks door result. */
export type CompanyContractListDoorResult =
  | { ok: true; value: DriverHomeDocumentLink[] }
  | { ok: false; reason: 'disabled' }

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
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

function isVisibleContractStatus(status: string): boolean {
  return (ONBOARDING_DRIVER_HOME_CONTRACT_VISIBLE_STATUSES as readonly string[]).includes(
    status,
  )
}

/** Existing Media bind helper. PDFs use the original bytes. */
export function driverHomeCompanyContractDownloadHref(mediaId: string): string {
  const id = asTrimmed(mediaId)
  if (!id) return ''
  return `/api/media/${encodeURIComponent(id)}?variant=original`
}

export function driverHomeCompanyContractStatusLabel(status: string): string {
  switch (asTrimmed(status)) {
    case 'sent':
      return 'Sent'
    case 'review':
      return 'Signed — waiting for the company'
    case 'signed':
      return 'Signed'
    default:
      return asTrimmed(status)
  }
}

export function driverHomeCompanyContractDownloadLabel(signedFile: boolean): string {
  return signedFile ? 'Download signed contract' : 'Download contract'
}

/**
 * Pick the current company-contract link for the driver home.
 * A company contract pins a submission id. Training-report links stay out.
 */
export function pickDriverHomeCompanyContract(
  links: ReadonlyArray<Partial<DriverHomeDocumentLink> | null | undefined>,
): DriverHomeCompanyContractView | null {
  const candidates: DriverHomeDocumentLink[] = []
  for (const row of links) {
    if (!row) continue
    const submissionId = asTrimmed(row.submissionId)
    const mediaId = asTrimmed(row.mediaId)
    const status = asTrimmed(row.status)
    if (!submissionId || !mediaId || !isVisibleContractStatus(status)) continue
    candidates.push({
      subjectKind: asTrimmed(row.subjectKind),
      subjectId: asTrimmed(row.subjectId),
      mediaId,
      title: asTrimmed(row.title) || 'Company contract',
      status,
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

  const link = candidates[0]!
  const signedFile = link.status === 'review' || link.status === 'signed'
  return {
    title: link.title,
    status: link.status,
    mediaId: link.mediaId,
    downloadHref: driverHomeCompanyContractDownloadHref(link.mediaId),
    signedFile,
  }
}

/**
 * Documents off or disabled → null (driver home unchanged).
 * Caller supplies the Documents door.
 */
export async function resolveDriverHomeCompanyContract(
  gates: { documentsEnabled: boolean },
  deps: {
    listViaDocuments: () => Promise<CompanyContractListDoorResult>
  },
): Promise<DriverHomeCompanyContractView | null> {
  if (!gates.documentsEnabled) return null

  const door = await deps.listViaDocuments()
  if (!door.ok) return null
  return pickDriverHomeCompanyContract(door.value)
}
