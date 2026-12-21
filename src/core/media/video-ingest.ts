/**
 * Video ingest store. Authorization stays on the route.
 * Writes `sf_media_assets` plus MediaStorage blobs. A refused file writes nothing.
 * Admin uses library caps and a public row. Member uses member caps and may
 * store a private object.
 */

import 'server-only'

import {
  claimMediaKey,
  getMediaAsset,
  insertMediaAsset,
  isPrivateMemberMediaAsset,
  replaceMediaAssetFile,
  type MediaWriteFile,
} from './document-store'
import {
  ensureLegacyCategoryRoots,
  getCategoryBySlug,
  resolveFolderForCategory,
  storagePrefixForCategory,
} from './category-store'
import { mediaLibraryPreviewKind } from './library-files'
import type { MediaSizesJson } from './media-record'
import { normalizeMediaFolder, normalizeMediaPurpose } from './pipeline'
import { toResolvedMedia, type ResolvedMedia } from './resolve'
import { getMediaPipelineRules } from './settings-store'
import { getMediaStorage } from './storage'
import { runAdminVideoIngest, type VideoIngestFailCode } from './video-ingest-run'
import type { VideoUploadAudience } from './video-pipeline'

export type IngestAdminVideoInput = {
  bytes: Uint8Array
  mime: string
  name: string
  size?: number
  alt?: string
  categoryRaw?: string
  folderRaw?: string
  purpose?: string
  tagRaw?: string
}

export type IngestAdminVideoResult =
  | {
      ok: true
      id: string
      path: string
      media: ResolvedMedia | null
      mimeType: string
      durationMs: number
    }
  | { ok: false; code: VideoIngestFailCode; error: string }

function storedVideoKeys(file: {
  path?: string | null
  sizes?: MediaSizesJson | null
}): string[] {
  const keys: string[] = []
  if (file.path) keys.push(file.path)
  for (const name of ['thumbnail', 'card', 'large'] as const) {
    const key = file.sizes?.[name]?.path
    if (key) keys.push(key)
  }
  return keys
}

async function deleteStoredVideoKeys(file: {
  path?: string | null
  sizes?: MediaSizesJson | null
}): Promise<void> {
  const storage = getMediaStorage()
  for (const key of storedVideoKeys(file)) {
    try {
      await storage.delete(key)
    } catch {
      // Row was not kept. A leftover blob is cleaned on the next pass.
    }
  }
}

export async function ingestAdminVideoUpload(
  input: IngestAdminVideoInput,
): Promise<IngestAdminVideoResult> {
  return ingestStoredVideoUpload({
    ...input,
    audience: 'admin',
    privateObject: false,
  })
}

export type IngestMemberVideoInput = {
  bytes: Uint8Array
  mime: string
  name: string
  size?: number
  alt?: string
  /** Chat drafts and other private member contexts. */
  privateObject?: boolean
}

/**
 * Member video store. Same ffmpeg delivery path as the admin library.
 * Ownership is recorded by the Media member door after this returns.
 */
export async function ingestMemberVideoFile(
  input: IngestMemberVideoInput,
): Promise<IngestAdminVideoResult> {
  return ingestStoredVideoUpload({
    bytes: input.bytes,
    mime: input.mime,
    name: input.name,
    size: input.size,
    alt: input.alt,
    folderRaw: 'general',
    purpose: 'other',
    audience: 'member',
    privateObject: input.privateObject === true,
  })
}

async function ingestStoredVideoUpload(
  input: IngestAdminVideoInput & {
    audience: VideoUploadAudience
    privateObject: boolean
  },
): Promise<IngestAdminVideoResult> {
  const alt =
    (input.alt ?? '').trim() || input.name.replace(/\.[^.]+$/, '') || 'Video'
  const categoryRaw = (input.categoryRaw ?? '').trim()
  const folderRaw = (input.folderRaw ?? '').trim()
  const purpose = normalizeMediaPurpose(input.purpose ?? 'other')
  const tagRaw = (input.tagRaw ?? '').trim()
  const privateObject = input.privateObject === true

  await ensureLegacyCategoryRoots()

  let categoryId: string | null = null
  if (categoryRaw && categoryRaw !== 'all') categoryId = categoryRaw

  let folder = categoryId
    ? await resolveFolderForCategory(categoryId)
    : normalizeMediaFolder(folderRaw || 'general')

  if (!categoryId && folderRaw) {
    const bySlug = await getCategoryBySlug(normalizeMediaFolder(folderRaw))
    if (bySlug) {
      categoryId = bySlug.id
      folder = await resolveFolderForCategory(categoryId)
    }
  }

  const rules = await getMediaPipelineRules()
  const decoded = await runAdminVideoIngest({
    bytes: input.bytes,
    mime: input.mime,
    name: input.name,
    size: input.size,
    ports: {
      storage: getMediaStorage(),
      claimKey: claimMediaKey,
      rules,
      videoRules: rules.video,
      keyPrefix: await storagePrefixForCategory(categoryId),
      visibility: privateObject ? 'private' : 'public',
      audience: input.audience,
    },
  })
  if (!decoded.ok) return decoded

  const file: MediaWriteFile = decoded.file
  try {
    const doc = await insertMediaAsset({
      alt,
      purpose,
      folder,
      categoryId,
      isPrivate: privateObject,
      tagIds: tagRaw ? [tagRaw] : [],
      file,
    })
    return {
      ok: true,
      id: doc.id,
      path: doc.path || file.path,
      media: toResolvedMedia(doc, { size: 'thumbnail', preferWebp: true }),
      mimeType: file.mimeType,
      durationMs: file.durationMs ?? 0,
    }
  } catch {
    await deleteStoredVideoKeys(file)
    return { ok: false, code: 'store', error: 'Could not store that video.' }
  }
}

/**
 * Replace the file on an existing library video. Reruns the V3 decode path
 * and keeps the same media id. A refused file leaves the current row.
 */
export async function replaceAdminVideoUpload(input: {
  id: string
  bytes: Uint8Array
  mime: string
  name: string
  size?: number
}): Promise<IngestAdminVideoResult> {
  const id = input.id.trim()
  if (!id) return { ok: false, code: 'store', error: 'Missing media id.' }
  if (await isPrivateMemberMediaAsset(id)) {
    return { ok: false, code: 'store', error: 'That file is not in the Media library.' }
  }

  const existing = await getMediaAsset(id)
  if (!existing) return { ok: false, code: 'store', error: 'Media not found.' }
  if (mediaLibraryPreviewKind(existing.mimeType, existing.filename) !== 'video') {
    return { ok: false, code: 'mime', error: 'Replace a video with a video file.' }
  }

  const rules = await getMediaPipelineRules()
  const decoded = await runAdminVideoIngest({
    bytes: input.bytes,
    mime: input.mime,
    name: input.name,
    size: input.size,
    ports: {
      storage: getMediaStorage(),
      claimKey: claimMediaKey,
      rules,
      videoRules: rules.video,
      keyPrefix: await storagePrefixForCategory(existing.categoryId),
      visibility: existing.private || existing.folder === 'forms' ? 'private' : 'public',
    },
  })
  if (!decoded.ok) return decoded

  const file: MediaWriteFile = decoded.file
  try {
    const doc = await replaceMediaAssetFile(id, file)
    if (!doc) {
      await deleteStoredVideoKeys(file)
      return { ok: false, code: 'store', error: 'Media not found.' }
    }
    const storage = getMediaStorage()
    const nextKeys = new Set(storedVideoKeys(doc))
    for (const key of storedVideoKeys(existing)) {
      if (nextKeys.has(key)) continue
      try {
        await storage.delete(key)
      } catch {
        // The new file is already the row. A leftover blob is not a failed replace.
      }
    }
    return {
      ok: true,
      id: doc.id,
      path: doc.path || file.path,
      media: toResolvedMedia(doc, { size: 'thumbnail', preferWebp: true }),
      mimeType: file.mimeType,
      durationMs: file.durationMs ?? 0,
    }
  } catch {
    await deleteStoredVideoKeys(file)
    return { ok: false, code: 'store', error: 'Could not store that video.' }
  }
}
