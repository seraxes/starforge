/**
 * Host shim — server door lives in `@starforge/module-documents`.
 *
 * Callers (Onboarding, Resources, …) import `@/modules/documents/api.server`
 * only. Do not import the package store or schema.
 */

import 'server-only'

export {
  DOCUMENTS_MODULE_ID,
  runDocumentsDoor,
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
} from '@starforge/module-documents/api.server'
export type {
  DocumentsDoorResult,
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
} from '@starforge/module-documents/api.server'
