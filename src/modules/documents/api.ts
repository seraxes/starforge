/**
 * Host shim — client door lives in `@starforge/module-documents`.
 *
 *   import { DOCUMENTS_MODULE_ID, runDocumentsDoor } from '@/modules/documents/api'
 *
 * Server reads / writes stay on `@/modules/documents/api.server`.
 */

export {
  DOCUMENTS_MODULE_ID,
  runDocumentsDoor,
  type DocumentsDoorResult,
} from '@starforge/module-documents/api'
