/**
 * @starforge/module-documents — optional Documents pack.
 * Schema stays in the host (`src/modules/documents/schema.ts`). Media stays in
 * the core tree (`requires` only). Signature HTTP stays in `@/core/signatures`.
 */

export { DOCUMENTS_MODULE_ID } from './ids'
export { runDocumentsDoor, type DocumentsDoorResult } from './door'
