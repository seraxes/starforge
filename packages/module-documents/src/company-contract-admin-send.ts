/**
 * Admin company-contract send (pure). Does not import db.
 * Staff bind a Media PDF to an onboarding subject and send through the
 * existing QES door. A viewer without the documents grant is refused.
 */

import { applySendCompanyContract, type CompanyContractResult, type CompanyContractSendDeps } from './company-contract'
import type { SendCompanyContractInput } from './company-contract-rules'
import { runDocumentsDoor, type DocumentsDoorResult } from './door'
import type { DocumentLinksBag } from './links'
import { decideDocumentsStaffEdit, type DocumentsStaffEditInput } from './staff'

export type AdminSendCompanyContractStaff = DocumentsStaffEditInput

/**
 * Admin send: staff grant required. Subject must be onboarding.
 * Pack off or authz failure → disabled and no write.
 * Missing QES writes nothing. No submission id writes nothing.
 */
export async function applyAdminCompanyContractSend(
  isEnabled: boolean | (() => boolean | Promise<boolean>),
  staff: AdminSendCompanyContractStaff,
  bag: DocumentLinksBag,
  input: SendCompanyContractInput,
  deps: CompanyContractSendDeps,
  opts?: { now?: Date; newId?: () => string },
): Promise<DocumentsDoorResult<CompanyContractResult>> {
  return runDocumentsDoor(
    async () => {
      const enabled = typeof isEnabled === 'function' ? await isEnabled() : isEnabled
      return enabled && decideDocumentsStaffEdit(staff)
    },
    async () => {
      const subjectKind = String(input.subjectKind ?? '').trim()
      if (subjectKind !== 'onboarding') {
        return { ok: false, error: 'Admin send binds an onboarding subject.' }
      }
      return applySendCompanyContract(bag, input, deps, opts)
    },
  )
}
