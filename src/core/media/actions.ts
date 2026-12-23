'use server'

import { revalidatePath } from '@/core/content/defer-revalidate'

import { recordCurrentAdminActivity } from '@/core/audit'
import { requireAdminArea } from '@/core/acl/access'
import type { AclGrantLevel } from '@/core/acl/levels'

import { getMediaAnalysisPort } from './analysis'
import type { MediaAnalysisResult } from './analysis/types'
import type { MediaCategoryNode } from './categories'
import {
  createMediaCategory,
  deleteMediaCategory,
  ensureLegacyCategoryRoots,
  findCategoryById,
  listMediaCategoryTree,
  renameMediaCategory,
  resolveFolderForCategory,
} from './category-store'
import {
  addMediaAssetTag,
  getMediaAsset,
  isPrivateMemberMediaAsset,
  listAssetPlacements,
  setMediaAssetCategory,
  setMediaAssetPurpose,
  updateMediaAssetDetails,
} from './document-store'
import { resolvePostedMediaEncodeFlags, getMediaEncodePolicy } from './encode-policy'
import { ingestImageUpload, removeMediaAsset, replaceMediaFile } from './ingest'
import { placeMediaAssetInCategory, syncMediaCategoryFolders } from './place-asset'
import { isLottieJson } from './lottie-file'
import {
  isAdminLibraryUploadAllowed,
  isAdminLibraryVideoFile,
  mediaLibraryPreviewKind,
  resolveAdminLibraryMime,
} from './library-files'
import {
  mediaSuggestionPatchIsEmpty,
  mergeMediaAnalysisSuggestions,
  parseMediaBulkIds,
  type MediaSuggestionPatch,
} from './library-query'
import {
  isMediaEncodeGroupMode,
  normalizeMediaEncodeGroupMap,
  normalizeMediaPipelineRules,
  normalizeMediaPurpose,
  type MediaEncodeGroupMode,
  type MediaEncodePolicy,
  type MediaFolder,
  type MediaPipelineRules,
  type MediaPurpose,
} from './pipeline'
import {
  VIDEO_AUDIO_BITRATE_KBPS_MAX,
  VIDEO_AUDIO_BITRATE_KBPS_MIN,
  VIDEO_BITRATE_KBPS_MAX,
  VIDEO_BITRATE_KBPS_MIN,
  VIDEO_CRF_MAX,
  VIDEO_CRF_MIN,
  VIDEO_DURATION_SEC_MAX,
  VIDEO_DURATION_SEC_MIN,
  VIDEO_MAX_HEIGHT_MAX,
  VIDEO_MAX_HEIGHT_MIN,
  videoUploadMiBToBytes,
} from './video-pipeline'
import {
  listMedia,
  listMediaTagOptions,
  toResolvedMedia,
  type MediaTagOption,
  type ResolvedMedia,
} from './resolve'
import { getMediaPipelineRules, saveMediaPipelineRules } from './settings-store'
import { getMediaStorageInfo } from './storage'
import {
  collectPrivateKeysFromPlacements,
  localMediaRootExists,
  mediaS3SyncSummary,
  runMediaSyncS3,
} from './sync-s3'
import { createMediaTag, renameMediaTag } from './tag-store'

export type MediaActionState = {
  error?: string
  ok?: boolean
  message?: string
  media?: ResolvedMedia
  /** Analyze action — raw port results for UI. */
  analysis?: MediaAnalysisResult[]
  /** Merged suggestions awaiting confirm. */
  suggestions?: MediaSuggestionPatch
  /** Bulk delete/move/tag counts. */
  affected?: number
}

async function requireMediaAdmin(
  min: AclGrantLevel = 'edit',
): Promise<MediaActionState | null> {
  const admin = await requireAdminArea('admin.media', min)
  if (!admin) {
    return { error: 'Sign in with Media access (Users → ACL) or as an app admin.' }
  }
  const storage = getMediaStorageInfo()
  if (!storage.ready) {
    return {
      error: storage.detail || 'Media storage is not ready. Use local disk storage.',
    }
  }
  return null
}

export async function listMediaAction(input?: {
  category?: string
  folder?: string
  purpose?: string
  tag?: string
  tagMode?: string
  q?: string
  limit?: number
  page?: number
}): Promise<{ error?: string; result?: Awaited<ReturnType<typeof listMedia>> }> {
  const denied = await requireMediaAdmin('view')
  if (denied) return { error: denied.error }

  try {
    await syncMediaCategoryFolders()
    const result = await listMedia(input)
    return { result }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to list media.' }
  }
}

/** Shared Tags options for MediaPicker / library facets. */
export async function listMediaTagOptionsAction(): Promise<{
  error?: string
  tags?: MediaTagOption[]
}> {
  const denied = await requireMediaAdmin('view')
  if (denied) return { error: denied.error }

  try {
    const tags = await listMediaTagOptions()
    return { tags }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to list tags.' }
  }
}

/** Nested Categories tree for Media library sidebar / picker. */
export async function listMediaCategoryTreeAction(): Promise<{
  error?: string
  tree?: MediaCategoryNode[]
}> {
  const denied = await requireMediaAdmin('view')
  if (denied) return { error: denied.error }

  try {
    await ensureLegacyCategoryRoots()
    const tree = await listMediaCategoryTree()
    return { tree }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Failed to list folders.' }
  }
}

export async function createMediaCategoryAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const denied = await requireMediaAdmin()
  if (denied) return denied

  const title = String(formData.get('title') ?? '').trim()
  const parentId = String(formData.get('parentId') ?? '').trim()
  const result = await createMediaCategory({
    title,
    parentId: parentId && parentId !== 'all' ? parentId : null,
    ownerUserId: '',
  })
  if (result.error) return { error: result.error }
  revalidatePath('/admin/media')
  return { ok: true, message: 'Folder created.' }
}

export async function renameMediaCategoryAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const denied = await requireMediaAdmin()
  if (denied) return denied

  const id = String(formData.get('id') ?? '').trim()
  const title = String(formData.get('title') ?? '').trim()
  const existing = await findCategoryById(id)
  if (!existing || existing.ownerUserId) {
    return { error: 'Folder not found.' }
  }
  const result = await renameMediaCategory({ id, title })
  if (result.error) return { error: result.error }
  revalidatePath('/admin/media')
  return { ok: true, message: 'Folder renamed.' }
}

export async function deleteMediaCategoryAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const denied = await requireMediaAdmin('manage')
  if (denied) return denied

  const id = String(formData.get('id') ?? '').trim()
  const existing = await findCategoryById(id)
  if (!existing || existing.ownerUserId) {
    return { error: 'Folder not found.' }
  }
  const result = await deleteMediaCategory({ id })
  if (result.error) return { error: result.error }
  revalidatePath('/admin/media')
  return { ok: true, message: 'Folder deleted.' }
}

/** Current viewer’s decode / resize choice flags for upload UI. */
export async function getMediaEncodePolicyAction(): Promise<
  MediaEncodePolicy | { error: string }
> {
  try {
    return await getMediaEncodePolicy()
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Could not load encode policy.' }
  }
}

/**
 * Lottie JSON becomes a public sticker (purpose `sticker`).
 * Any other JSON is refused. Images and documents keep the posted purpose.
 */
async function prepareAdminLibraryUpload(
  file: File,
): Promise<{ ok: true; file: File; purpose: string } | { ok: false; error: string }> {
  const mimeType = resolveAdminLibraryMime(file.type, file.name)
  const lottie = mimeType === 'application/json' || file.name.toLowerCase().endsWith('.json')
  if (!lottie) {
    const uploadFile =
      mimeType === file.type
        ? file
        : new File([await file.arrayBuffer()], file.name, { type: mimeType })
    return { ok: true, file: uploadFile, purpose: '' }
  }
  const buf = Buffer.from(await file.arrayBuffer())
  if (!isLottieJson(buf)) {
    return {
      ok: false,
      error: 'That file is not a Lottie animation. Export JSON from LottieFiles.',
    }
  }
  const name = file.name.toLowerCase().endsWith('.json') ? file.name : `${file.name}.json`
  return {
    ok: true,
    file: new File([buf], name, { type: 'application/json' }),
    purpose: 'sticker',
  }
}

export async function uploadMediaAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const denied = await requireMediaAdmin()
  if (denied) return denied

  const file = formData.get('file')
  if (!(file instanceof File) || file.size <= 0) {
    return { error: 'Choose a file to upload.' }
  }
  const documents = formData.get('libraryDocuments') === '1'
  if (!isAdminLibraryUploadAllowed(file.type, file.name, { documents })) {
    return {
      error: documents
        ? 'That file type is not allowed. Use an image, PDF, Word document, plain text file, or a Lottie JSON.'
        : 'Only image uploads are supported in this library.',
    }
  }

  try {
    const { decodeToWebp, resize } = await resolvePostedMediaEncodeFlags(formData)
    const prepared = await prepareAdminLibraryUpload(file)
    if (!prepared.ok) return { error: prepared.error }
    // Shared pipeline + sf_media_* write — also used by member uploads (ingest.ts).
    const { media } = await ingestImageUpload({
      file: prepared.file,
      alt: String(formData.get('alt') ?? ''),
      categoryRaw: String(formData.get('category') ?? ''),
      folderRaw: String(formData.get('folder') ?? ''),
      purpose: prepared.purpose || String(formData.get('purpose') ?? 'photo'),
      tagRaw: String(formData.get('tag') ?? ''),
      decodeToWebp,
      resize,
    })

    revalidatePath('/admin/media')
    return {
      ok: true,
      message: 'Uploaded.',
      ...(media ? { media } : {}),
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Upload failed.' }
  }
}

function clampPostedInt(
  raw: FormDataEntryValue | null,
  min: number,
  max: number,
  fallback: number,
): number {
  if (raw == null || raw === '') return fallback
  const n = Number(raw)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

function parseGroupModeFormMap(
  formData: FormData,
  prefix: string,
): Record<string, MediaEncodeGroupMode> {
  const out: Record<string, MediaEncodeGroupMode> = {}
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith(prefix)) continue
    const id = key.slice(prefix.length).trim()
    if (!id) continue
    const mode = String(value)
    if (isMediaEncodeGroupMode(mode)) out[id] = mode
  }
  return normalizeMediaEncodeGroupMap(out)
}

export async function deleteMediaAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const denied = await requireMediaAdmin('manage')
  if (denied) return denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing media id.' }
  if (await isPrivateMemberMediaAsset(id)) {
    return { error: 'That file is not in the Media library.' }
  }

  try {
    await removeMediaAsset(id)
    await recordCurrentAdminActivity('media.delete', { type: 'media', id })
    revalidatePath('/admin/media')
    return { ok: true, message: 'Deleted.' }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Delete failed.' }
  }
}

function collectBulkIds(formData: FormData): string[] {
  const fromMulti = formData.getAll('ids').flatMap((v) => parseMediaBulkIds(v))
  const fromCsv = parseMediaBulkIds(formData.get('idsCsv') ?? formData.get('ids'))
  return parseMediaBulkIds([...fromMulti, ...fromCsv])
}

/** Bulk delete selected media (Phase 3). */
export async function bulkDeleteMediaAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const denied = await requireMediaAdmin('manage')
  if (denied) return denied

  const ids = collectBulkIds(formData)
  if (!ids.length) return { error: 'Select at least one item.' }

  try {
    let affected = 0
    for (const id of ids) {
      if (await isPrivateMemberMediaAsset(id)) continue
      await removeMediaAsset(id)
      affected += 1
    }
    await recordCurrentAdminActivity('media.bulk-delete', {
      type: 'media',
      id: String(affected),
    })
    // Client router.refresh() after ok — avoid folding a full library RSC into this action.
    return {
      ok: true,
      message: affected === 1 ? 'Deleted 1 item.' : `Deleted ${affected} items.`,
      affected,
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Bulk delete failed.' }
  }
}

/**
 * Bulk move (category) and/or add a tag on selected media.
 * Pass `category` and/or `tag` — at least one required.
 */
export async function bulkUpdateMediaAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const denied = await requireMediaAdmin()
  if (denied) return denied

  const ids = collectBulkIds(formData)
  if (!ids.length) return { error: 'Select at least one item.' }

  const categoryRaw = String(formData.get('category') ?? '').trim()
  const tagRaw = String(formData.get('tag') ?? '').trim()
  const clearCategory = formData.get('clearCategory') === '1'
  const hasCategory = clearCategory || (categoryRaw && categoryRaw !== 'all')
  const hasTag = Boolean(tagRaw)
  if (!hasCategory && !hasTag) {
    return { error: 'Choose a folder and/or tag for the bulk update.' }
  }

  try {
    let categoryId: string | null = null
    let folder: MediaFolder | undefined
    if (clearCategory) {
      categoryId = null
      folder = 'general'
    } else if (hasCategory) {
      const cat = await findCategoryById(categoryRaw)
      if (!cat) return { error: 'Invalid folder.' }
      categoryId = cat.id
      folder = await resolveFolderForCategory(categoryId)
    }

    const tagId = tagRaw.trim()
    if (hasTag && !tagId) return { error: 'Invalid tag.' }

    let affected = 0
    for (const id of ids) {
      if (await isPrivateMemberMediaAsset(id)) continue
      const existing = await getMediaAsset(id)
      if (!existing) continue
      if (hasCategory && folder) {
        await setMediaAssetCategory({ id, categoryId, folder })
        await placeMediaAssetInCategory(id)
      }
      if (hasTag) await addMediaAssetTag(id, tagId)
      affected += 1
    }

    // Do not revalidatePath here — Next folds the refreshed RSC tree into the
    // action response, which freezes the library UI until listMedia finishes.
    // The client calls router.refresh() after ok instead.
    return {
      ok: true,
      message: affected === 1 ? 'Updated 1 item.' : `Updated ${affected} items.`,
      affected,
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Bulk update failed.' }
  }
}

/**
 * Run MediaAnalysisPort on one media item (explicit Analyze — never auto).
 * Returns suggestions for confirm; does not write Media fields.
 */
export async function analyzeMediaAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const denied = await requireMediaAdmin()
  if (denied) return denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing media id.' }

  try {
    const doc = await getMediaAsset(id)
    if (!doc) return { error: 'Media not found.' }

    const port = getMediaAnalysisPort()
    const hooks = port.list().map((a) => a.id)
    if (!hooks.length) {
      return { error: 'No analysis adapters registered.' }
    }

    const mime = (doc.mimeType || 'application/octet-stream').toLowerCase()
    const url = typeof doc.url === 'string' ? doc.url : undefined
    const analysis = await port.run({
      mediaId: doc.id,
      mime,
      source: {
        ...(url ? { url } : {}),
      },
      purpose: normalizeMediaPurpose(doc.purpose),
      hooks,
    })

    const suggestions = mergeMediaAnalysisSuggestions(analysis)
    return {
      ok: true,
      message:
        analysis.length === 1
          ? analysis[0]?.summary || 'Analysis complete.'
          : `Ran ${analysis.length} analyzers.`,
      analysis,
      ...(mediaSuggestionPatchIsEmpty(suggestions) ? {} : { suggestions }),
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Analyze failed.' }
  }
}

/** Apply confirmed analysis suggestions to a Media document. */
export async function applyMediaAnalysisSuggestionsAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const denied = await requireMediaAdmin()
  if (denied) return denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing media id.' }
  if (await isPrivateMemberMediaAsset(id)) {
    return { error: 'That file is not in the Media library.' }
  }

  const alt = String(formData.get('alt') ?? '').trim()
  const purposeRaw = String(formData.get('purpose') ?? '').trim()
  const categoryRaw = String(formData.get('categoryId') ?? '').trim()
  const tagIds = parseMediaBulkIds(formData.get('tagIds'))

  if (!alt && !purposeRaw && !categoryRaw && !tagIds.length) {
    return { error: 'Nothing to apply.' }
  }

  try {
    const existing = await getMediaAsset(id)
    if (!existing) return { error: 'Media not found.' }

    let categoryId = existing.categoryId
    let folder: string | undefined
    if (categoryRaw) {
      const cat = await findCategoryById(categoryRaw)
      if (!cat) return { error: 'Invalid folder.' }
      categoryId = cat.id
      folder = await resolveFolderForCategory(cat.id)
    }
    const nextTags = tagIds.length
      ? [...new Set([...existing.tagIds, ...tagIds])]
      : existing.tagIds

    const doc = await updateMediaAssetDetails({
      id,
      alt: alt || existing.alt,
      purpose: purposeRaw ? normalizeMediaPurpose(purposeRaw) : normalizeMediaPurpose(existing.purpose),
      categoryId,
      ...(folder !== undefined ? { folder } : {}),
      isPrivate: existing.private,
      tagIds: nextTags,
    })
    if (categoryId !== existing.categoryId) await placeMediaAssetInCategory(id)
    revalidatePath('/admin/media')
    const media = doc
      ? toResolvedMedia(doc, { size: 'thumbnail', preferWebp: true })
      : null
    return {
      ok: true,
      message: 'Suggestions applied.',
      ...(media ? { media } : {}),
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Could not apply suggestions.' }
  }
}

/**
 * Single-item metadata edit (alt, purpose, category, tags, private).
 * A category change also moves the stored object under that category prefix.
 */
export async function updateMediaDetailsAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const denied = await requireMediaAdmin()
  if (denied) return denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing media id.' }
  if (await isPrivateMemberMediaAsset(id)) {
    return { error: 'That file is not in the Media library.' }
  }

  const alt = String(formData.get('alt') ?? '').trim()
  if (!alt) return { error: 'Add a short label for this file.' }

  const purpose = normalizeMediaPurpose(String(formData.get('purpose') ?? 'photo'))
  const categoryRaw = String(formData.get('category') ?? '').trim()
  const tagIds = formData
    .getAll('tagIds')
    .map((value) => String(value).trim())
    .filter(Boolean)
  const isPrivate = formData.get('private') === '1'

  try {
    let categoryId: string | null = null
    let folder: string | undefined
    if (categoryRaw) {
      const cat = await findCategoryById(categoryRaw)
      if (!cat) return { error: 'Invalid folder.' }
      categoryId = cat.id
      folder = await resolveFolderForCategory(cat.id)
    }

    const existing = await getMediaAsset(id)
    await updateMediaAssetDetails({
      id,
      alt,
      purpose,
      categoryId,
      ...(folder !== undefined ? { folder } : {}),
      isPrivate,
      tagIds,
    })
    if (!existing || categoryId !== existing.categoryId) await placeMediaAssetInCategory(id)
    return { ok: true, message: 'Saved.' }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Could not save media.' }
  }
}

/**
 * In-place file replace. `replaceMediaFile` runs sharp and regenerates
 * thumbnail / card / large. Metadata stays on the same document.
 */
export async function replaceMediaFileAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const denied = await requireMediaAdmin('manage')
  if (denied) return denied

  const id = String(formData.get('id') ?? '').trim()
  if (!id) return { error: 'Missing media id.' }
  if (await isPrivateMemberMediaAsset(id)) {
    return { error: 'That file is not in the Media library.' }
  }

  const file = formData.get('file')
  if (!(file instanceof File) || file.size <= 0) {
    return { error: 'Choose a file to replace the current one.' }
  }
  if (
    isAdminLibraryVideoFile(file.type, file.name) ||
    !isAdminLibraryUploadAllowed(file.type, file.name, { documents: true })
  ) {
    return {
      error:
        'That file type is not allowed. Use an image, PDF, Word document, plain text file, or a Lottie JSON.',
    }
  }

  const existing = await getMediaAsset(id)
  if (existing && mediaLibraryPreviewKind(existing.mimeType, existing.filename) === 'video') {
    return { error: 'Replace a video with a video file.' }
  }

  try {
    const { decodeToWebp, resize } = await resolvePostedMediaEncodeFlags(formData)
    const prepared = await prepareAdminLibraryUpload(file)
    if (!prepared.ok) return { error: prepared.error }
    const { media } = await replaceMediaFile({
      id,
      file: prepared.file,
      decodeToWebp,
      resize,
    })
    if (prepared.purpose === 'sticker') {
      await setMediaAssetPurpose(id, 'sticker')
    }
    return {
      ok: true,
      message: 'File replaced.',
      ...(media ? { media } : {}),
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Could not replace file.' }
  }
}

export async function createMediaTagAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const denied = await requireMediaAdmin()
  if (denied) return denied

  const result = await createMediaTag({ title: String(formData.get('title') ?? '') })
  if ('error' in result) return { error: result.error }
  return { ok: true, message: 'Tag created.' }
}

export async function renameMediaTagAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const denied = await requireMediaAdmin()
  if (denied) return denied

  const result = await renameMediaTag({
    id: String(formData.get('id') ?? ''),
    title: String(formData.get('title') ?? ''),
  })
  if ('error' in result) return { error: result.error }
  return { ok: true, message: 'Tag renamed.' }
}

export async function saveMediaPipelineSettingsAction(
  _prev: MediaActionState,
  formData: FormData,
): Promise<MediaActionState> {
  const admin = await requireAdminArea('admin.media', 'manage')
  if (!admin) {
    return { error: 'Sign in with Media manage access (Users → ACL) or as an app admin.' }
  }

  const current = await getMediaPipelineRules()
  const next: MediaPipelineRules = normalizeMediaPipelineRules({
    ...current,
    maxWidth: formData.get('maxWidth'),
    maxHeight: formData.get('maxHeight'),
    jpegQuality: formData.get('jpegQuality'),
    webpQuality: formData.get('webpQuality'),
    keepPngForLogos: formData.get('keepPngForLogos') === 'on',
    decodeByGroup: parseGroupModeFormMap(formData, 'decodeByGroup:'),
    resizeByGroup: parseGroupModeFormMap(formData, 'resizeByGroup:'),
    sizes: {
      thumbnail: formData.get('sizeThumbnail') ?? current.sizes.thumbnail,
      card: formData.get('sizeCard') ?? current.sizes.card,
      large: formData.get('sizeLarge') ?? current.sizes.large,
    },
    video: {
      adminMaxUploadBytes: videoUploadMiBToBytes(
        formData.get('videoAdminMaxUploadMiB'),
        current.video.adminMaxUploadBytes,
      ),
      adminMaxDurationSec: clampPostedInt(
        formData.get('videoAdminMaxDurationSec'),
        VIDEO_DURATION_SEC_MIN,
        VIDEO_DURATION_SEC_MAX,
        current.video.adminMaxDurationSec,
      ),
      memberMaxUploadBytes: videoUploadMiBToBytes(
        formData.get('videoMemberMaxUploadMiB'),
        current.video.memberMaxUploadBytes,
      ),
      memberMaxDurationSec: clampPostedInt(
        formData.get('videoMemberMaxDurationSec'),
        VIDEO_DURATION_SEC_MIN,
        VIDEO_DURATION_SEC_MAX,
        current.video.memberMaxDurationSec,
      ),
      maxHeight: clampPostedInt(
        formData.get('videoMaxHeight'),
        VIDEO_MAX_HEIGHT_MIN,
        VIDEO_MAX_HEIGHT_MAX,
        current.video.maxHeight,
      ),
      crf: clampPostedInt(
        formData.get('videoCrf'),
        VIDEO_CRF_MIN,
        VIDEO_CRF_MAX,
        current.video.crf,
      ),
      videoBitrateKbps: clampPostedInt(
        formData.get('videoBitrateKbps'),
        VIDEO_BITRATE_KBPS_MIN,
        VIDEO_BITRATE_KBPS_MAX,
        current.video.videoBitrateKbps,
      ),
      audioBitrateKbps: clampPostedInt(
        formData.get('videoAudioBitrateKbps'),
        VIDEO_AUDIO_BITRATE_KBPS_MIN,
        VIDEO_AUDIO_BITRATE_KBPS_MAX,
        current.video.audioBitrateKbps,
      ),
    },
  })

  try {
    await saveMediaPipelineRules(next)
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Could not save Media settings.' }
  }

  revalidatePath('/admin/media')
  revalidatePath('/admin/media/settings')
  return { ok: true, message: 'Saved.' }
}

export async function syncLocalMediaToS3Action(
  _prev: MediaActionState,
  _formData: FormData,
): Promise<MediaActionState> {
  const admin = await requireAdminArea('admin.media', 'manage')
  if (!admin) {
    return { error: 'Sign in with Media manage access (Users → ACL) or as an app admin.' }
  }

  if (!(await localMediaRootExists())) {
    return { error: 'Local media folder is missing.' }
  }

  let privateKeys = new Set<string>()
  try {
    privateKeys = collectPrivateKeysFromPlacements(await listAssetPlacements())
  } catch {
    // Sync can still upload; private ACL falls back to the forms/ prefix.
  }

  try {
    const result = await runMediaSyncS3({
      apply: true,
      deleteLocal: false,
      privateKeys,
    })
    const summary = mediaS3SyncSummary(result)
    if (!summary.ok) return { error: summary.error }
    revalidatePath('/admin/media')
    revalidatePath('/admin/media/settings')
    return { ok: true, message: summary.message }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Could not sync media to S3.' }
  }
}

export type { MediaFolder, MediaPurpose, ResolvedMedia, MediaSuggestionPatch }
