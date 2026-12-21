/**
 * Media member video door. Signed-in members upload one clip through the
 * dedicated route (not the 12 MB image Server Action). Sniff, member caps,
 * RateLimiter, and the V3 ffmpeg delivery path. A refused file writes nothing.
 */

import 'server-only'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { isPrivateMemberMediaContext } from '@/core/media/privacy'
import type { ResolvedMedia } from '@/core/media/resolve'
import { getMediaStorageInfo } from '@/core/media/storage'
import { ingestMemberVideoFile } from '@/core/media/video-ingest'
import { decideVideoUpload } from '@/core/media/video-sniff'
import { getMediaPipelineRules } from '@/core/media/settings-store'
import { getRateLimiter } from '@/core/security/rate-limit'

import {
  MEMBER_UPLOAD_HOURLY_LIMIT,
  normalizeMemberMediaContext,
  recordMemberMedia,
} from './member'

export type MemberVideoUploadResult =
  | {
      ok: true
      id: string
      mimeType: string
      durationMs: number
      media: ResolvedMedia | null
    }
  | { ok: false; status: number; error: string }

/**
 * Store one member video and record ownership. Guest, over-cap, MIME mismatch,
 * and missing ffmpeg write nothing.
 */
export async function ingestMemberVideoUpload(input: {
  userId: string
  banned?: boolean | null
  file: File
  context?: unknown
  alt?: string
}): Promise<MemberVideoUploadResult> {
  const userId = input.userId.trim()
  if (!userId) {
    return { ok: false, status: 401, error: 'Sign in to upload videos.' }
  }
  if (input.banned) {
    return { ok: false, status: 403, error: 'This account cannot upload videos.' }
  }

  const storage = getMediaStorageInfo()
  if (!storage.ready) {
    return { ok: false, status: 503, error: 'Video uploads are not available right now.' }
  }

  const file = input.file
  if (!(file instanceof File) || file.size <= 0) {
    return { ok: false, status: 400, error: 'Choose a video to upload.' }
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  const rules = await getMediaPipelineRules()
  const decided = decideVideoUpload({
    mime: file.type,
    name: file.name,
    bytes,
    size: file.size,
    audience: 'member',
    rules: rules.video,
  })
  if (!decided.ok) {
    if (file.size > rules.video.memberMaxUploadBytes) {
      return { ok: false, status: 400, error: 'That video is over the member size cap.' }
    }
    return {
      ok: false,
      status: 400,
      error: 'That file is not an allowed video, or the type does not match the bytes.',
    }
  }

  const limited = await getRateLimiter().consume(`member-media:${userId}`, {
    limit: MEMBER_UPLOAD_HOURLY_LIMIT,
    windowSec: 3600,
  })
  if (!limited.ok) {
    return { ok: false, status: 429, error: 'Too many uploads — try again later.' }
  }

  const context = normalizeMemberMediaContext(input.context)
  if (isPrivateMemberMediaContext(context)) {
    const settings = await getSiteSettings()
    if (!isCatalogModuleEnabled(settings, MODULE_IDS.chat)) {
      return { ok: false, status: 403, error: 'Chat uploads are not available right now.' }
    }
  }

  const stored = await ingestMemberVideoFile({
    bytes,
    mime: file.type,
    name: file.name,
    size: file.size,
    alt: input.alt,
    privateObject: isPrivateMemberMediaContext(context),
  })
  if (!stored.ok) {
    const status = stored.code === 'ffmpeg' ? 503 : 400
    return { ok: false, status, error: stored.error }
  }

  await recordMemberMedia({ userId, mediaId: stored.id, context })
  return {
    ok: true,
    id: stored.id,
    mimeType: stored.mimeType,
    durationMs: stored.durationMs,
    media: stored.media,
  }
}
