/**
 * Resources → Documents public door (R3).
 * Advanced must not static-import advanced — load Documents through
 * `loadModuleDoor('documents-api-server')` → renderDocumentTemplate on
 * `@/modules/documents/api.server`. Does not import Documents store or schema.
 * Does not call sendDocumentForSignature / DocuSign.
 */

import 'server-only'

import type {
  HandoverDocumentsDoorResult,
  HandoverDocumentsRenderInput,
} from './handover-protocol'

type DocumentsApiServerDoor = {
  renderDocumentTemplate: (
    input: HandoverDocumentsRenderInput,
  ) => Promise<HandoverDocumentsDoorResult>
}

async function loadDocumentsApiServerDoor(): Promise<DocumentsApiServerDoor | null> {
  try {
    const { loadModuleDoor } = await import('@/generated/module-registry.server')
    const door = await loadModuleDoor('documents-api-server')
    if (!door || typeof door.renderDocumentTemplate !== 'function') {
      return null
    }
    return door as unknown as DocumentsApiServerDoor
  } catch {
    return null
  }
}

/**
 * Render the resources-handover template.
 * Missing / disabled door → `{ ok: false, reason: 'disabled' }`.
 */
export async function renderHandoverViaDocuments(
  args: HandoverDocumentsRenderInput,
): Promise<HandoverDocumentsDoorResult> {
  const door = await loadDocumentsApiServerDoor()
  if (!door) return { ok: false, reason: 'disabled' }
  return door.renderDocumentTemplate(args)
}
