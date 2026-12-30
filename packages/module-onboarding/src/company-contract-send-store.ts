/**
 * Person-card company-contract send.
 * Advanced must not static-import advanced — load Documents through the Core
 * door slot (`loadModuleDoor('documents-api-server')` → api.server
 * `sendCompanyContract`). Same pattern as training-store → renderDocumentTemplate.
 * Does not read Documents tables. Does not write the contract slot in this slice.
 */

import 'server-only'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import {
  resolvePersonCardCompanyContractSend,
  type CompanyContractSendDoorInput,
  type CompanyContractSendDoorResult,
  type PersonCardCompanyContractSendInput,
  type ResolvePersonCardCompanyContractSendResult,
} from './company-contract-documents-bridge'
import { getDocumentSlot } from './valid-until-store'

type DocumentsSendDoor = {
  sendCompanyContract: (
    input: CompanyContractSendDoorInput,
  ) => Promise<CompanyContractSendDoorResult>
}

async function loadDocumentsSendDoor(): Promise<DocumentsSendDoor | null> {
  try {
    const { loadModuleDoor } = await import('@/generated/module-registry.server')
    const door = await loadModuleDoor('documents-api-server')
    if (!door || typeof door.sendCompanyContract !== 'function') return null
    return door as unknown as DocumentsSendDoor
  } catch {
    return null
  }
}

async function sendViaDocumentsDoor(
  args: CompanyContractSendDoorInput,
): Promise<CompanyContractSendDoorResult> {
  const door = await loadDocumentsSendDoor()
  if (!door) return { ok: false, reason: 'disabled' }
  return door.sendCompanyContract(args)
}

/**
 * Documents on → sendCompanyContract. Off or disabled → leave the contract
 * slot unchanged. Slot mediaId / validUntil stay as they are in this slice.
 */
export async function sendPersonCardCompanyContract(
  input: PersonCardCompanyContractSendInput,
): Promise<ResolvePersonCardCompanyContractSendResult> {
  const settings = await getSiteSettings()
  const documentsEnabled = isCatalogModuleEnabled(settings, MODULE_IDS.documents)
  const existing = await getDocumentSlot(input.userId, 'contract')
  const slot = {
    mediaId: existing?.mediaId ?? '',
    validUntil: existing?.validUntil ?? '',
  }

  return resolvePersonCardCompanyContractSend(
    { documentsEnabled },
    input,
    slot,
    { sendViaDocuments: sendViaDocumentsDoor },
  )
}
