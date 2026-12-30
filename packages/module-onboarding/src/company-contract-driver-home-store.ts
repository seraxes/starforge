/**
 * Driver-home company-contract read.
 * Advanced must not static-import advanced — load Documents through the Core
 * door slot (`loadModuleDoor('documents-api-server')` → api.server
 * `listDocumentLinks`). Same pattern as training-store → renderDocumentTemplate.
 * Does not read Documents tables. Does not write the contract slot in this slice.
 */

import 'server-only'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import {
  ONBOARDING_DRIVER_HOME_CONTRACT_SUBJECT_KINDS,
  resolveDriverHomeCompanyContract,
  type CompanyContractListDoorResult,
  type DriverHomeCompanyContractView,
  type DriverHomeDocumentLink,
} from './company-contract-driver-home'

type DocumentsListDoor = {
  listDocumentLinks: (input: {
    subjectKind: string
    subjectId: string
  }) => Promise<CompanyContractListDoorResult>
}

async function loadDocumentsListDoor(): Promise<DocumentsListDoor | null> {
  try {
    const { loadModuleDoor } = await import('@/generated/module-registry.server')
    const door = await loadModuleDoor('documents-api-server')
    if (!door || typeof door.listDocumentLinks !== 'function') return null
    return door as unknown as DocumentsListDoor
  } catch {
    return null
  }
}

function asLinkList(value: unknown): DriverHomeDocumentLink[] {
  if (!Array.isArray(value)) return []
  const out: DriverHomeDocumentLink[] = []
  for (const row of value) {
    if (!row || typeof row !== 'object') continue
    const item = row as Record<string, unknown>
    out.push({
      subjectKind: String(item.subjectKind ?? '').trim(),
      subjectId: String(item.subjectId ?? '').trim(),
      mediaId: String(item.mediaId ?? '').trim(),
      title: String(item.title ?? '').trim(),
      status: String(item.status ?? '').trim(),
      submissionId: String(item.submissionId ?? '').trim(),
      generation: Number(item.generation ?? 1) || 1,
      createdAt:
        item.createdAt instanceof Date ||
        typeof item.createdAt === 'string' ||
        typeof item.createdAt === 'number'
          ? item.createdAt
          : null,
    })
  }
  return out
}

async function listViaDocumentsDoor(
  userId: string,
): Promise<CompanyContractListDoorResult> {
  const door = await loadDocumentsListDoor()
  if (!door) return { ok: false, reason: 'disabled' }

  const links: DriverHomeDocumentLink[] = []
  for (const subjectKind of ONBOARDING_DRIVER_HOME_CONTRACT_SUBJECT_KINDS) {
    const listed = await door.listDocumentLinks({ subjectKind, subjectId: userId })
    if (!listed.ok) return { ok: false, reason: 'disabled' }
    links.push(...asLinkList(listed.value))
  }
  return { ok: true, value: links }
}

/**
 * Documents on → company-contract view for this courier.
 * Off or disabled → null. Driver home stays as it is today.
 */
export async function loadDriverHomeCompanyContract(
  userId: string,
): Promise<DriverHomeCompanyContractView | null> {
  const id = userId.trim()
  if (!id) return null

  const settings = await getSiteSettings()
  const documentsEnabled = isCatalogModuleEnabled(settings, MODULE_IDS.documents)

  try {
    return await resolveDriverHomeCompanyContract(
      { documentsEnabled },
      { listViaDocuments: () => listViaDocumentsDoor(id) },
    )
  } catch {
    return null
  }
}
