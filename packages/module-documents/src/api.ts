/**
 * product:documents public door (client-safe surface, package).
 *
 * Host callers use `@/modules/documents/api`. Server reads / writes stay on
 * `@/modules/documents/api.server` → `./api.server`.
 */

export { DOCUMENTS_MODULE_ID } from './ids'
export { runDocumentsDoor } from './door'
export type { DocumentsDoorResult } from './door'
