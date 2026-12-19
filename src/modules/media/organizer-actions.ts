'use server'

/**
 * Public organizer library actions. Same Media store as `/admin/media`.
 * Decode to WebP and Resize stay on. Folder writes stay with the organizer.
 */

import { getAppSession } from '@/core/auth/session'
import { getAccessViewer } from '@/core/acl/access'
import {
  createMediaCategory,
  deleteMediaCategory,
  findCategoryById,
  listMediaCategoryTree,
  renameMediaCategory,
} from '@/core/media/category-store'
import type { MediaCategoryNode } from '@/core/media/categories'
import { ingestImageUpload, removeMediaAsset } from '@/core/media/ingest'
import type { ResolvedMedia } from '@/core/media/resolve'
import { getMediaStorageInfo } from '@/core/media/storage'
import { getRateLimiter } from '@/core/security/rate-limit'
import { revalidatePath } from '@/core/content/defer-revalidate'

import {
  MEMBER_UPLOAD_HOURLY_LIMIT,
  MEMBER_UPLOAD_MAX_BYTES,
  isMemberUploadMimeAllowed,
  listOrganizerLibraryMedia,
  memberOwnsMedia,
  normalizeMemberMediaContext,
  recordMemberMedia,
} from './member'
import {
  resolveOrganizerLibraryOwner,
  viewerMayManageOrganizerFolders,
  viewerMayOpenOrganizerLibrary,
  viewerMayUploadToOrganizerLibrary,
} from './organizer-access-server'
import {
  organizerLibraryForcesPipeline,
  PUBLIC_ACCOUNT_MEDIA_PATH,
} from './organizer-library'

export type OrganizerMediaActionState = {
  error?: string
  ok?: boolean
  message?: string
  media?: ResolvedMedia
}

async function requireSignedIn(): Promise<
  | { ok: true; userId: string }
  | { ok: false; error: string }
> {
  const session = await getAppSession()
  const user = session?.user as { id?: string; banned?: boolean | null } | undefined
  if (!user?.id) return { ok: false, error: 'Sign in to open this library.' }
  if (user.banned) return { ok: false, error: 'This account cannot use this library.' }
  return { ok: true, userId: user.id }
}

async function libraryOwnerFromForm(formData: FormData): Promise<string> {
  const viewer = await getAccessViewer()
  return resolveOrganizerLibraryOwner({
    viewer,
    requestedOwnerUserId: String(formData.get('libraryOwnerUserId') ?? ''),
  })
}

export async function listOrganizerMediaLibraryAction(input?: {
  ownerUserId?: string
  categoryId?: string
}): Promise<{
  error?: string
  docs?: ResolvedMedia[]
  tree?: MediaCategoryNode[]
  canManageFolders?: boolean
  ownerUserId?: string
}> {
  const signed = await requireSignedIn()
  if (!signed.ok) return { error: signed.error }
  const viewer = await getAccessViewer()
  const ownerUserId = await resolveOrganizerLibraryOwner({
    viewer,
    requestedOwnerUserId: input?.ownerUserId,
  })
  if (!(await viewerMayOpenOrganizerLibrary(ownerUserId, viewer))) {
    return { error: 'You cannot open that library.' }
  }
  try {
    const [docs, tree, canManageFolders] = await Promise.all([
      listOrganizerLibraryMedia(ownerUserId, {
        categoryId: input?.categoryId,
        limit: 200,
      }),
      listMediaCategoryTree(ownerUserId),
      viewerMayManageOrganizerFolders(ownerUserId, viewer),
    ])
    return { docs, tree, canManageFolders, ownerUserId }
  } catch {
    return { error: 'Could not load this library.' }
  }
}

export async function uploadOrganizerMediaAction(
  _prev: OrganizerMediaActionState,
  formData: FormData,
): Promise<OrganizerMediaActionState> {
  const signed = await requireSignedIn()
  if (!signed.ok) return { error: signed.error }

  const storage = getMediaStorageInfo()
  if (!storage.ready) {
    return { error: 'Image uploads are not available right now.' }
  }

  const ownerUserId = await libraryOwnerFromForm(formData)
  if (!(await viewerMayUploadToOrganizerLibrary(ownerUserId))) {
    return { error: 'You cannot upload into that library.' }
  }

  const file = formData.get('file')
  if (!(file instanceof File) || file.size <= 0) {
    return { error: 'Choose an image to upload.' }
  }
  if (file.size > MEMBER_UPLOAD_MAX_BYTES) {
    const mb = Math.floor(MEMBER_UPLOAD_MAX_BYTES / (1024 * 1024))
    return { error: `Image is too large (max ${mb} MB).` }
  }
  if (!isMemberUploadMimeAllowed(file.type)) {
    return { error: 'Use a PNG, JPEG, GIF, or WebP image.' }
  }

  const limited = await getRateLimiter().consume(`member-media:${signed.userId}`, {
    limit: MEMBER_UPLOAD_HOURLY_LIMIT,
    windowSec: 3600,
  })
  if (!limited.ok) {
    return { error: 'Too many uploads — try again later.' }
  }

  const categoryRaw = String(formData.get('category') ?? '').trim()
  if (categoryRaw && categoryRaw !== 'all') {
    const cat = await findCategoryById(categoryRaw)
    if (!cat || cat.ownerUserId !== ownerUserId) {
      return { error: 'Choose a folder from this library.' }
    }
  }

  const pipeline = organizerLibraryForcesPipeline()
  const context = normalizeMemberMediaContext(formData.get('context') ?? 'organizer-library')

  try {
    const { id, media } = await ingestImageUpload({
      file,
      alt: String(formData.get('alt') ?? ''),
      categoryRaw: categoryRaw && categoryRaw !== 'all' ? categoryRaw : '',
      folderRaw: '',
      purpose: 'photo',
      decodeToWebp: pipeline.decodeToWebp,
      resize: pipeline.resize,
    })
    await recordMemberMedia({ userId: ownerUserId, mediaId: id, context })
    revalidatePath(PUBLIC_ACCOUNT_MEDIA_PATH)
    return { ok: true, message: 'Uploaded.', ...(media ? { media } : {}) }
  } catch {
    return { error: 'Upload failed. Try a different image.' }
  }
}

export async function createOrganizerMediaFolderAction(
  _prev: OrganizerMediaActionState,
  formData: FormData,
): Promise<OrganizerMediaActionState> {
  const signed = await requireSignedIn()
  if (!signed.ok) return { error: signed.error }
  const ownerUserId = await libraryOwnerFromForm(formData)
  if (!(await viewerMayManageOrganizerFolders(ownerUserId))) {
    return { error: 'Only the organizer may add folders.' }
  }
  const result = await createMediaCategory({
    title: String(formData.get('title') ?? ''),
    parentId: String(formData.get('parentId') ?? ''),
    ownerUserId,
  })
  if (result.error) return { error: result.error }
  revalidatePath(PUBLIC_ACCOUNT_MEDIA_PATH)
  return { ok: true, message: 'Folder created.' }
}

export async function renameOrganizerMediaFolderAction(
  _prev: OrganizerMediaActionState,
  formData: FormData,
): Promise<OrganizerMediaActionState> {
  const signed = await requireSignedIn()
  if (!signed.ok) return { error: signed.error }
  const ownerUserId = await libraryOwnerFromForm(formData)
  if (!(await viewerMayManageOrganizerFolders(ownerUserId))) {
    return { error: 'Only the organizer may rename folders.' }
  }
  const id = String(formData.get('id') ?? '').trim()
  const cat = await findCategoryById(id)
  if (!cat || cat.ownerUserId !== ownerUserId) {
    return { error: 'Folder not found.' }
  }
  const result = await renameMediaCategory({
    id,
    title: String(formData.get('title') ?? ''),
  })
  if (result.error) return { error: result.error }
  revalidatePath(PUBLIC_ACCOUNT_MEDIA_PATH)
  return { ok: true, message: 'Folder renamed.' }
}

export async function deleteOrganizerMediaFolderAction(
  _prev: OrganizerMediaActionState,
  formData: FormData,
): Promise<OrganizerMediaActionState> {
  const signed = await requireSignedIn()
  if (!signed.ok) return { error: signed.error }
  const ownerUserId = await libraryOwnerFromForm(formData)
  if (!(await viewerMayManageOrganizerFolders(ownerUserId))) {
    return { error: 'Only the organizer may delete folders.' }
  }
  const id = String(formData.get('id') ?? '').trim()
  const cat = await findCategoryById(id)
  if (!cat || cat.ownerUserId !== ownerUserId) {
    return { error: 'Folder not found.' }
  }
  const result = await deleteMediaCategory({ id })
  if (result.error) return { error: result.error }
  revalidatePath(PUBLIC_ACCOUNT_MEDIA_PATH)
  return { ok: true, message: 'Folder deleted.' }
}

export async function deleteOrganizerMediaAction(
  _prev: OrganizerMediaActionState,
  formData: FormData,
): Promise<OrganizerMediaActionState> {
  const signed = await requireSignedIn()
  if (!signed.ok) return { error: signed.error }
  const ownerUserId = await libraryOwnerFromForm(formData)
  if (!(await viewerMayManageOrganizerFolders(ownerUserId))) {
    return { error: 'Only the organizer may delete files.' }
  }
  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing media id.' }
  if (!(await memberOwnsMedia(ownerUserId, id))) {
    return { error: 'Choose a file from this library.' }
  }
  try {
    await removeMediaAsset(id)
    revalidatePath(PUBLIC_ACCOUNT_MEDIA_PATH)
    return { ok: true, message: 'Deleted.' }
  } catch {
    return { error: 'Delete failed.' }
  }
}
