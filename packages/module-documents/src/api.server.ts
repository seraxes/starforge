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
import {
  decideDocumentsMediaServeAccess as decideDocumentsMediaServeAccessInStore,
  documentsContractMediaIsBound as documentsContractMediaIsBoundInStore,
} from './media-serve-store'
import type { DocumentsMediaServeDecision } from './media-serve-store'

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
export type { DocumentsMediaServeDecision } from './media-serve-store'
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
 * On signed, stores the new Media id on that same link. A QES company-contract
 * courier complete sets status `review`. Company QES complete on `review`
 * sets status `signed`. Replay of the same event id does not insert a second
 * file.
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
 * submissionId, provider id, envelope id, status `sent`. A new send requires a
 * QES-capable Core signature provider. No submission id → error inside the door
 * and no row. Pack off / authz → disabled. Missing QES writes nothing.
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
 * Driver signs a sent company contract. Drawn-image rows require a signature
 * Media id + accept. A QES row (envelope id set) refuses a drawn image.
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
 * Signing user is refused even with the grant. A QES row completes through
 * the Core signature port and stores the signed `mediaId`. Drawn-image
 * countersign on a QES row is refused. Pack off / authz → disabled.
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
 * Serve gate for a media id. A company-contract file is bound when a link
 * stores that mediaId. Unbound → `{ bound: false }` so the host continues to
 * the Chat and Social gates. Bound and refused → `{ bound: true, allow: false }`.
 * Host routes call this through `loadModuleDoor('documents-api-server')`.
 * Documents off still denies a bound contract file.
 */
export async function decideDocumentsMediaServeAccess(input: {
  mediaId: string
  viewerUserId: string | null
}): Promise<DocumentsMediaServeDecision> {
  return decideDocumentsMediaServeAccessInStore(input)
}

/**
 * Host fallback when the Documents checker is missing. True when the media id
 * is a company-contract file and must 404.
 */
export async function documentsContractMediaIsBound(
  mediaId: string,
): Promise<boolean> {
  return documentsContractMediaIsBoundInStore(mediaId)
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
