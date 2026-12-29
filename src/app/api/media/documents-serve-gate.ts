/**
 * App-route helper: ask Documents whether this media id is a company-contract
 * file and may be served. product:media stays free of Documents imports —
 * routes use loadModuleDoor. A missing Documents checker still asks the same
 * door for the contract bind so a bound file does not fall through.
 */

import 'server-only'

import { getAppSession } from '@/core/auth/session'
import { loadModuleDoor } from '@/generated/module-registry.server'

export type DocumentsServeGate =
  | { kind: 'unbound' }
  | { kind: 'allow' }
  | { kind: 'deny' }

async function denyWhenDocumentsContract(
  mediaId: string,
): Promise<DocumentsServeGate> {
  try {
    const door = await loadModuleDoor('documents-api-server')
    if (!door) return { kind: 'unbound' }
    const boundCheck = door.documentsContractMediaIsBound as
      | ((id: string) => Promise<boolean>)
      | undefined
    if (!boundCheck) return { kind: 'deny' }
    return (await boundCheck(mediaId)) ? { kind: 'deny' } : { kind: 'unbound' }
  } catch (error) {
    console.error('[media] documents missing-door bind lookup failed', error)
    return { kind: 'deny' }
  }
}

/**
 * Documents bind check for a media id. Bound and refused, a thrown checker, or
 * a missing Documents door on a Documents-bound file → deny (404). A file that
 * is not a Documents contract continues to the Chat and Social gates.
 */
export async function gateDocumentsMediaServe(
  mediaId: string,
): Promise<DocumentsServeGate> {
  const id = mediaId.trim()
  if (!id) return { kind: 'deny' }

  try {
    const session = await getAppSession()
    const viewerUserId = session?.user?.id?.trim() || null
    const door = await loadModuleDoor('documents-api-server')
    const decide = door?.decideDocumentsMediaServeAccess as
      | ((input: {
          mediaId: string
          viewerUserId: string | null
        }) => Promise<
          | { bound: false }
          | { bound: true; allow: false }
          | { bound: true; allow: true }
        >)
      | undefined
    if (!decide) return denyWhenDocumentsContract(id)
    const decision = await decide({ mediaId: id, viewerUserId })
    if (!decision.bound) return { kind: 'unbound' }
    return decision.allow ? { kind: 'allow' } : { kind: 'deny' }
  } catch (error) {
    console.error('[media] documents serve gate failed', error)
    return { kind: 'deny' }
  }
}
