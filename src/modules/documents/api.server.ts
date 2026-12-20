/**
 * Host shim — server door lives in `@seraxes/module-documents`.
 *
 * Callers (Onboarding, Resources, …) import `@/modules/documents/api.server`
 * only. Do not import the package store or schema.
 *
 * Account doors: exportOwnDocumentsRecord / hideOwnedDocumentsContent /
 * purgeOwnDocumentsRecord on `documents-api-server` (`loadModuleDoor`).
 */

import 'server-only'

export {
  DOCUMENTS_MODULE_ID,
  runDocumentsDoor,
  DOCUMENTS_ACCOUNT_TABLE_NAMES,
  DOCUMENTS_ACCOUNT_REGISTRY,
  listRegisteredDocumentsAccountTables,
  listSfDocumentsTablesFromSchemaSource,
  exportOwnDocumentsRecordPure,
  hideOwnedDocumentsContentPure,
  purgeOwnDocumentsRecordPure,
  exportOwnDocumentsRecordFromDb,
  hideOwnedDocumentsContentInDb,
  purgeOwnDocumentsRecordFromDb,
  exportOwnDocumentsRecord,
  hideOwnedDocumentsContent,
  purgeOwnDocumentsRecord,
  listDocumentLinks,
  bindDocumentMedia,
  renderDocumentTemplate,
  sendDocumentForSignature,
  applyDocumentSignatureWebhook,
  applyDocumentSignatureWebhookVerified,
  sendCompanyContract,
  signCompanyContract,
  countersignCompanyContract,
  voidCompanyContract,
  createDocumentLinksMemory,
  bindDocumentMediaThroughDoor,
  listDocumentLinksThroughDoor,
  createDocumentRenderMemory,
  renderDocumentTemplateThroughDoor,
  createDocumentSigningMemory,
  sendDocumentForSignatureThroughDoor,
  applyDocumentSignatureWebhookThroughDoor,
  createCompanyContractMemory,
  sendCompanyContractThroughDoor,
  signCompanyContractThroughDoor,
  countersignCompanyContractThroughDoor,
  voidCompanyContractThroughDoor,
} from '@seraxes/module-documents/api.server'
export type {
  DocumentsDoorResult,
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  AccountDoorRefuseReason,
  DocumentsAccountTableName,
  BindDocumentMediaInput,
  BindDocumentMediaResult,
  DocumentLinkRecord,
  ListDocumentLinksInput,
  RenderDocumentTemplateInput,
  RenderDocumentTemplateResult,
  ApplyDocumentSignatureWebhookInput,
  SendDocumentForSignatureInput,
  ApplyDocumentSignatureWebhookResult,
  SendDocumentForSignatureResult,
  CountersignCompanyContractInput,
  SendCompanyContractInput,
  SignCompanyContractInput,
  VoidCompanyContractInput,
  CompanyContractResult,
} from '@seraxes/module-documents/api.server'
