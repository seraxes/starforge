/**
 * product:documents — serve-time media access for company-contract files.
 *
 * App routes `/api/media/[id]` and `/api/media/file/[...key]` call
 * `decideDocumentsMediaServeAccess` through `loadModuleDoor('documents-api-server')`.
 * product:media must not import this pack. Documents keeps the link and the
 * signed mediaId. Media keeps the bytes.
 */

import 'server-only'

import { eq } from 'drizzle-orm'

import { db } from '@/core/db'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { sfDocumentsLinks } from '@/modules/documents/schema'

import { isDocumentSubjectKind } from './links-rules'
import {
  decideDocumentsMediaServe,
  documentsStaffMayServe,
  isMissingDocumentsTableError,
  linkIsDocumentsContract,
  viewerIsDocumentsContractCourier,
  type DocumentsContractServeLink,
  type DocumentsMediaServeDecision,
} from './media-serve-rules'

export type { DocumentsMediaServeDecision } from './media-serve-rules'

async function documentsIsEnabled(): Promise<boolean> {
  try {
    const settings = await getSiteSettings()
    return isCatalogModuleEnabled(settings, MODULE_IDS.documents)
  } catch {
    return false
  }
}

async function viewerIsDocumentsStaff(
  viewerUserId: string | null,
): Promise<boolean> {
  const id = (viewerUserId ?? '').trim()
  if (!id) return false
  try {
    const { getAccessViewer, viewerMayAccessAdminResource } = await import(
      '@/core/acl/access'
    )
    const viewer = await getAccessViewer()
    if (!viewer.userId || viewer.userId !== id) return false
    const hasDocumentsEditGrant = await viewerMayAccessAdminResource(
      viewer,
      'admin.documents',
      'edit',
    )
    return documentsStaffMayServe({
      isAppAdmin: viewer.isAppAdmin,
      hasDocumentsEditGrant,
    })
  } catch {
    return false
  }
}

async function listContractLinksForMedia(
  mediaId: string,
): Promise<DocumentsContractServeLink[]> {
  const rows = await db
    .select({
      subjectKind: sfDocumentsLinks.subjectKind,
      subjectId: sfDocumentsLinks.subjectId,
      submissionId: sfDocumentsLinks.submissionId,
      signerUserId: sfDocumentsLinks.signerUserId,
      mediaId: sfDocumentsLinks.mediaId,
    })
    .from(sfDocumentsLinks)
    .where(eq(sfDocumentsLinks.mediaId, mediaId))

  const links: DocumentsContractServeLink[] = []
  for (const row of rows) {
    const subjectKind = (row.subjectKind ?? '').trim()
    if (!isDocumentSubjectKind(subjectKind)) continue
    const link: DocumentsContractServeLink = {
      subjectKind,
      subjectId: (row.subjectId ?? '').trim(),
      submissionId: (row.submissionId ?? '').trim(),
      signerUserId: (row.signerUserId ?? '').trim(),
      mediaId: (row.mediaId ?? '').trim(),
    }
    if (linkIsDocumentsContract(link)) links.push(link)
  }
  return links
}

/**
 * Serve gate for a media id. A Documents contract is a company-contract link
 * whose mediaId matches. Unbound → `{ bound: false }` so the host continues
 * to the Chat and Social gates. Documents off 404s a bound contract file.
 */
export async function decideDocumentsMediaServeAccess(input: {
  mediaId: string
  viewerUserId: string | null
}): Promise<DocumentsMediaServeDecision> {
  const mediaId = input.mediaId.trim()
  if (!mediaId) return { bound: true, allow: false }

  let links: DocumentsContractServeLink[]
  try {
    links = await listContractLinksForMedia(mediaId)
  } catch (error) {
    if (isMissingDocumentsTableError(error)) return { bound: false }
    throw error
  }

  if (links.length === 0) return { bound: false }

  const enabled = await documentsIsEnabled()
  const isStaff = await viewerIsDocumentsStaff(input.viewerUserId)
  const isCourier = links.some((link) =>
    viewerIsDocumentsContractCourier(link, input.viewerUserId),
  )

  return decideDocumentsMediaServe({
    bound: true,
    documentsEnabled: enabled,
    viewerUserId: input.viewerUserId,
    isCourier,
    isStaff,
  })
}

/**
 * Host fallback when the Documents door or checker is missing.
 * A company-contract mediaId is bound and must 404. A missing table is unbound.
 * Any other lookup error throws so the host gate can fail closed.
 */
export async function documentsContractMediaIsBound(
  mediaId: string,
): Promise<boolean> {
  const id = mediaId.trim()
  if (!id) return true
  try {
    const links = await listContractLinksForMedia(id)
    return links.length > 0
  } catch (error) {
    if (isMissingDocumentsTableError(error)) return false
    throw error
  }
}
