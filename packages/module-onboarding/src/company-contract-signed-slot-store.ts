/**
 * Person-card signed company-contract slot write.
 * Advanced must not static-import advanced — load Documents through the Core
 * door slot (`loadModuleDoor('documents-api-server')` → api.server
 * `listDocumentLinks`). Same pattern as training-store → renderDocumentTemplate.
 * Does not read Documents tables. validUntil stays on the contract slot.
 */

import 'server-only'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import {
  ONBOARDING_SIGNED_CONTRACT_SUBJECT_KINDS,
  resolvePersonCardSignedContractSlot,
  type PersonCardContractSlotSnapshot,
  type SignedContractDocumentLink,
  type SignedContractListDoorResult,
} from './company-contract-signed-slot'
import { getDocumentSlot, upsertDocumentSlot } from './valid-until-store'

type DocumentsListDoor = {
  listDocumentLinks: (input: {
    subjectKind: string
    subjectId: string
  }) => Promise<SignedContractListDoorResult>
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

function asLinkList(value: unknown): SignedContractDocumentLink[] {
  if (!Array.isArray(value)) return []
  const out: SignedContractDocumentLink[] = []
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
): Promise<SignedContractListDoorResult> {
  const door = await loadDocumentsListDoor()
  if (!door) return { ok: false, reason: 'disabled' }

  const links: SignedContractDocumentLink[] = []
  for (const subjectKind of ONBOARDING_SIGNED_CONTRACT_SUBJECT_KINDS) {
    const listed = await door.listDocumentLinks({ subjectKind, subjectId: userId })
    if (!listed.ok) return { ok: false, reason: 'disabled' }
    links.push(...asLinkList(listed.value))
  }
  return { ok: true, value: links }
}

/**
 * After signed, store the returned mediaId on the contract slot.
 * Documents off or disabled, or a contract that is not signed, leaves the
 * slot mediaId unchanged. validUntil stays on that slot.
 */
export async function syncPersonCardSignedContractSlot(
  userId: string,
): Promise<PersonCardContractSlotSnapshot> {
  const id = userId.trim()
  const existing = id ? await getDocumentSlot(id, 'contract') : null
  const slot = {
    mediaId: existing?.mediaId ?? '',
    validUntil: existing?.validUntil ?? '',
  }
  if (!id) return slot

  const settings = await getSiteSettings()
  const documentsEnabled = isCatalogModuleEnabled(settings, MODULE_IDS.documents)

  let resolved
  try {
    resolved = await resolvePersonCardSignedContractSlot(
      { documentsEnabled },
      slot,
      { listViaDocuments: () => listViaDocumentsDoor(id) },
    )
  } catch {
    return slot
  }

  if (resolved.action !== 'store') return resolved.slot
  if (resolved.slot.mediaId === slot.mediaId) return resolved.slot

  const written = await upsertDocumentSlot({
    userId: id,
    kind: 'contract',
    mediaId: resolved.slot.mediaId,
    validUntil: resolved.slot.validUntil,
  })
  if (!written.ok) return slot
  return {
    mediaId: written.slot.mediaId,
    validUntil: written.slot.validUntil,
  }
}
