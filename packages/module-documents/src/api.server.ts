/**
 * product:documents server door (package).
 *
 * Host callers use `@/modules/documents/api.server`. When Documents is off,
 * door helpers return `{ ok: false, reason: 'disabled' }` and do not write.
 * Authz failure on bind / render / send / webhook / company contract uses the
 * same reason.
 *
 * Account doors: exportOwnDocumentsRecord / hideOwnedDocumentsContent /
 * purgeOwnDocumentsRecord on `documents-api-server` (`loadModuleDoor`).
 */

import 'server-only'

import {
  exportOwnDocumentsRecordFromDb,
  hideOwnedDocumentsContentInDb,
  purgeOwnDocumentsRecordFromDb,
} from './account-store'
import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
} from './account'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { runDocumentsDoor, type DocumentsDoorResult } from './door'
import type { BindDocumentMediaInput } from './links-rules'
import {
  bindDocumentMediaInStore,
  listDocumentLinksForSubject,
} from './links-store'
import type {
  BindDocumentMediaResult,
  DocumentLinkRecord,
  ListDocumentLinksInput,
} from './links'
import type { RenderDocumentTemplateInput } from './render-rules'
import type { RenderDocumentTemplateResult } from './render'
import { renderDocumentTemplateInStore } from './render-store'
import type {
  ApplyDocumentSignatureWebhookInput,
  SendDocumentForSignatureInput,
} from './signing-rules'
import type {
  ApplyDocumentSignatureWebhookResult,
  SendDocumentForSignatureResult,
} from './signing'
import {
  applyDocumentSignatureWebhookInStore,
  sendDocumentForSignatureInStore,
} from './signing-store'
import type {
  CountersignCompanyContractInput,
  SendCompanyContractInput,
  SignCompanyContractInput,
  VoidCompanyContractInput,
} from './company-contract-rules'
import type { CompanyContractResult } from './company-contract'
import {
  countersignCompanyContractInStore,
  sendCompanyContractInStore,
  signCompanyContractInStore,
  voidCompanyContractInStore,
} from './company-contract-store'

export { DOCUMENTS_MODULE_ID } from './ids'
export { runDocumentsDoor } from './door'
export type { DocumentsDoorResult } from './door'
export type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  AccountDoorRefuseReason,
  DocumentsAccountTableName,
} from './account'
export {
  DOCUMENTS_ACCOUNT_TABLE_NAMES,
  DOCUMENTS_ACCOUNT_REGISTRY,
  listRegisteredDocumentsAccountTables,
  listSfDocumentsTablesFromSchemaSource,
  exportOwnDocumentsRecord as exportOwnDocumentsRecordPure,
  hideOwnedDocumentsContent as hideOwnedDocumentsContentPure,
  purgeOwnDocumentsRecord as purgeOwnDocumentsRecordPure,
} from './account'
export {
  exportOwnDocumentsRecordFromDb,
  hideOwnedDocumentsContentInDb,
  purgeOwnDocumentsRecordFromDb,
} from './account-store'
export type { BindDocumentMediaInput } from './links-rules'
export type {
  BindDocumentMediaResult,
  DocumentLinkRecord,
  ListDocumentLinksInput,
} from './links'
export type { RenderDocumentTemplateInput } from './render-rules'
export type { RenderDocumentTemplateResult } from './render'
export type {
  ApplyDocumentSignatureWebhookInput,
  SendDocumentForSignatureInput,
} from './signing-rules'
export type {
  ApplyDocumentSignatureWebhookResult,
  SendDocumentForSignatureResult,
} from './signing'
export type {
  CountersignCompanyContractInput,
  SendCompanyContractInput,
  SignCompanyContractInput,
  VoidCompanyContractInput,
} from './company-contract-rules'
export type { CompanyContractResult } from './company-contract'
export {
  createDocumentLinksMemory,
  bindDocumentMediaThroughDoor,
  listDocumentLinksThroughDoor,
} from './links'
export {
  createDocumentRenderMemory,
  renderDocumentTemplateThroughDoor,
} from './render'
export {
  createDocumentSigningMemory,
  sendDocumentForSignatureThroughDoor,
  applyDocumentSignatureWebhookThroughDoor,
} from './signing'
export {
  createCompanyContractMemory,
  sendCompanyContractThroughDoor,
  signCompanyContractThroughDoor,
  countersignCompanyContractThroughDoor,
  voidCompanyContractThroughDoor,
} from './company-contract'

async function documentsEnabled(): Promise<boolean> {
  const settings = await getSiteSettings()
  return isCatalogModuleEnabled(settings, MODULE_IDS.documents)
}

/** List document links for one subject. Pack off → disabled. */
export async function listDocumentLinks(
  input: ListDocumentLinksInput,
): Promise<DocumentsDoorResult<DocumentLinkRecord[]>> {
  return runDocumentsDoor(documentsEnabled, () => listDocumentLinksForSubject(input))
}

/**
 * Bind an existing mediaId onto a subject. Does not create file bytes.
 * Pack off, or `authorized: false`, → disabled and does not write.
 * Unknown subject kinds (e.g. `page`) are refused inside the door and do not write.
 */
export async function bindDocumentMedia(
  input: BindDocumentMediaInput & { authorized: boolean },
): Promise<DocumentsDoorResult<BindDocumentMediaResult>> {
  return runDocumentsDoor(
    async () => (await documentsEnabled()) && input.authorized,
    () => bindDocumentMediaInStore(input),
  )
}

/**
 * Render a template into Media and return the mediaId.
 * Caller passes merge values — does not read Onboarding, Fleet, or Forms tables.
 * Unique key: subject kind + subject id + template id + generation
 * (second render updates that generation when status is empty/draft/sent).
 * When status is signed, refuses and does not write.
 * Pack off, or `authorized: false`, → disabled and does not write.
 */
export async function renderDocumentTemplate(
  input: RenderDocumentTemplateInput & { authorized: boolean },
): Promise<DocumentsDoorResult<RenderDocumentTemplateResult>> {
  return runDocumentsDoor(
    async () => (await documentsEnabled()) && input.authorized,
    () => renderDocumentTemplateInStore(input),
  )
}

/**
 * Send the current generation for signature via the Core signature port.
 * Stores the envelope id and sets status `sent` on that link.
 * Pack off, or `authorized: false`, → disabled and does not write.
 */
export async function sendDocumentForSignature(
  input: SendDocumentForSignatureInput & { authorized: boolean },
): Promise<DocumentsDoorResult<SendDocumentForSignatureResult>> {
  return runDocumentsDoor(
    async () => (await documentsEnabled()) && input.authorized,
    () => sendDocumentForSignatureInStore(input),
  )
}

/**
 * Apply a signature webhook. Transaction keyed by provider event id.
 * On signed, stores the new Media id on that same link. Replay of the same
 * event id does not insert a second file.
 * Pack off, or `authorized: false`, → disabled and does not write.
 */
export async function applyDocumentSignatureWebhook(
  input: ApplyDocumentSignatureWebhookInput & { authorized: boolean },
): Promise<DocumentsDoorResult<ApplyDocumentSignatureWebhookResult>> {
  return runDocumentsDoor(
    async () => (await documentsEnabled()) && input.authorized,
    () => applyDocumentSignatureWebhookInStore(input),
  )
}

/**
 * Webhook route door — HMAC verification replaces caller-supplied `authorized`.
 * In-process callers must still pass `authorized` on `applyDocumentSignatureWebhook`.
 */
export async function applyDocumentSignatureWebhookVerified(
  input: ApplyDocumentSignatureWebhookInput,
): Promise<DocumentsDoorResult<ApplyDocumentSignatureWebhookResult>> {
  return runDocumentsDoor(documentsEnabled, () => applyDocumentSignatureWebhookInStore(input))
}

/**
 * Send a company contract. Pins the caller’s mediaId, stores address / ev_id /
 * submissionId, status `sent`. Does not use DocuSign. No submission id → error
 * inside the door and no row. Pack off / authz → disabled.
 */
export async function sendCompanyContract(
  input: SendCompanyContractInput & { authorized: boolean },
): Promise<DocumentsDoorResult<CompanyContractResult>> {
  return runDocumentsDoor(
    async () => (await documentsEnabled()) && input.authorized,
    () => sendCompanyContractInStore(input),
  )
}

/**
 * Driver signs a sent company contract. Requires signature Media id + accept.
 * Status → `review`. A newer activeTemplateId inserts a waiting row and does
 * not change the sent mediaId. Pack off / authz → disabled.
 */
export async function signCompanyContract(
  input: SignCompanyContractInput & { authorized: boolean },
): Promise<DocumentsDoorResult<CompanyContractResult>> {
  return runDocumentsDoor(
    async () => (await documentsEnabled()) && input.authorized,
    () => signCompanyContractInStore(input),
  )
}

/**
 * Countersign by a different user with the documents grant.
 * Signing user is refused even with the grant. Pack off / authz → disabled.
 */
export async function countersignCompanyContract(
  input: CountersignCompanyContractInput & { authorized: boolean },
): Promise<DocumentsDoorResult<CompanyContractResult>> {
  return runDocumentsDoor(
    async () => (await documentsEnabled()) && input.authorized,
    () => countersignCompanyContractInStore(input),
  )
}

/**
 * Void a company contract generation. Keeps the row. Pack off / authz → disabled.
 */
export async function voidCompanyContract(
  input: VoidCompanyContractInput & { authorized: boolean },
): Promise<DocumentsDoorResult<CompanyContractResult>> {
  return runDocumentsDoor(
    async () => (await documentsEnabled()) && input.authorized,
    () => voidCompanyContractInStore(input),
  )
}

/**
 * Account download block for this member’s Documents rows.
 * Through `loadModuleDoor('documents-api-server')`. Null when Documents is off or id empty.
 */
export async function exportOwnDocumentsRecord(
  userId: string,
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  if (!(await documentsEnabled())) return null
  return exportOwnDocumentsRecordFromDb(id)
}

/**
 * Hide this member’s Documents content. Keeps rows; never purges.
 * Through `loadModuleDoor('documents-api-server')`. Staff accounts refused.
 */
export async function hideOwnedDocumentsContent(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  if (!(await documentsEnabled())) return { ok: false, reason: 'disabled' }
  return hideOwnedDocumentsContentInDb(input)
}

/**
 * Purge this member’s Documents rows. Core retention final-delete only.
 * Through `loadModuleDoor('documents-api-server')`. Not called by hide.
 */
export async function purgeOwnDocumentsRecord(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  if (!(await documentsEnabled())) return { ok: false, reason: 'disabled' }
  return purgeOwnDocumentsRecordFromDb(input)
}
