/**
 * Admin video ingest orchestration.
 * Sniff, cap, ffprobe, ffmpeg delivery, poster WebP, MediaStorage write.
 * No db import — callers supply claim / insert. A refused file writes nothing.
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

import sharp from 'sharp'

import { renderMediaDerivatives, sizesFromStored } from './derivatives'
import { ffmpegReady, probeVideoFile, runFfmpeg } from './ffmpeg'
import type { MediaSizesJson } from './media-record'
import type { MediaPipelineRules } from './pipeline'
import { DEFAULT_MEDIA_PIPELINE_RULES } from './pipeline'
import type { MediaStorage } from './storage/types'
import { derivativeStorageKey, joinStorageKey } from './storage-key'
import {
  VIDEO_DELIVERY_EXT,
  VIDEO_DELIVERY_MIME,
  VIDEO_FFMPEG_MISSING,
  ffmpegDeliveryArgs,
  ffmpegPosterArgs,
} from './video-decode'
import { decideVideoUpload } from './video-sniff'
import {
  videoUploadByteCap,
  type VideoPipelineRules,
  type VideoUploadAudience,
} from './video-pipeline'

export type VideoIngestFailCode =
  | 'mime'
  | 'size'
  | 'duration'
  | 'ffmpeg'
  | 'decode'
  | 'store'

export type VideoIngestStoredFile = {
  filename: string
  path: string
  url: string
  mimeType: string
  filesize: number
  width: number | null
  height: number | null
  durationMs: number
  sizes: MediaSizesJson | null
}

export type VideoIngestRunResult =
  | { ok: true; file: VideoIngestStoredFile }
  | { ok: false; code: VideoIngestFailCode; error: string }

export type VideoIngestRunPorts = {
  storage: Pick<MediaStorage, 'put' | 'delete'>
  claimKey: (preferred: string, reserved: Set<string>) => Promise<string>
  rules?: MediaPipelineRules
  videoRules?: VideoPipelineRules
  keyPrefix: string
  visibility?: 'public' | 'private'
  audience?: VideoUploadAudience
  ffmpegReady?: () => Promise<boolean>
}

function stemOf(filename: string): string {
  const base = filename.replace(/\.[^.]+$/, '')
  return base || 'upload'
}

function safeUploadName(filename: string): string {
  const cleaned =
    (filename || `upload-${Date.now()}`)
      .replace(/[^\w.\-]+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 120) || `upload-${randomUUID()}`
  return cleaned.replace(/\.[^.]+$/, '') + VIDEO_DELIVERY_EXT
}

async function deleteKeys(
  storage: Pick<MediaStorage, 'delete'>,
  keys: string[],
): Promise<void> {
  for (const key of keys) {
    try {
      await storage.delete(key)
    } catch {
      // Best-effort cleanup after a failed write.
    }
  }
}

/**
 * Decode one sniffed video and store the delivery MP4 plus poster sizes.
 * Audience selects the admin or member cap. Failure deletes any blob this call wrote.
 */
export async function runAdminVideoIngest(input: {
  bytes: Uint8Array
  mime: string
  name: string
  size?: number
  ports: VideoIngestRunPorts
}): Promise<VideoIngestRunResult> {
  const rules = input.ports.rules ?? DEFAULT_MEDIA_PIPELINE_RULES
  const videoRules = input.ports.videoRules ?? rules.video
  const audience: VideoUploadAudience =
    input.ports.audience === 'member' ? 'member' : 'admin'
  const decided = decideVideoUpload({
    mime: input.mime,
    name: input.name,
    bytes: input.bytes,
    size: input.size ?? input.bytes.length,
    audience,
    rules: videoRules,
  })
  if (!decided.ok) {
    const size = input.size ?? input.bytes.length
    if (size > videoUploadByteCap(audience, videoRules)) {
      return {
        ok: false,
        code: 'size',
        error:
          audience === 'member'
            ? 'That video is over the member size cap.'
            : 'That video is over the admin size cap.',
      }
    }
    return {
      ok: false,
      code: 'mime',
      error: 'That file is not an allowed video, or the type does not match the bytes.',
    }
  }

  const ready = input.ports.ffmpegReady ?? ffmpegReady
  if (!(await ready())) {
    return { ok: false, code: 'ffmpeg', error: VIDEO_FFMPEG_MISSING }
  }

  const workDir = await mkdtemp(path.join(tmpdir(), 'sf-video-'))
  const written: string[] = []
  try {
    const sourcePath = path.join(workDir, `source${path.extname(input.name) || '.bin'}`)
    const deliveryPath = path.join(workDir, 'delivery.mp4')
    const posterPath = path.join(workDir, 'poster.png')
    await writeFile(sourcePath, Buffer.from(input.bytes))

    const probed = await probeVideoFile(sourcePath)
    if (!probed) {
      return { ok: false, code: 'decode', error: 'Could not read that video.' }
    }
    const durationOk = decideVideoUpload({
      mime: input.mime,
      name: input.name,
      bytes: input.bytes,
      size: input.size ?? input.bytes.length,
      audience,
      rules: videoRules,
      durationSec: probed.durationSec,
    })
    if (!durationOk.ok) {
      return {
        ok: false,
        code: 'duration',
        error:
          audience === 'member'
            ? 'That video is over the member duration cap.'
            : 'That video is over the admin duration cap.',
      }
    }

    try {
      await runFfmpeg(ffmpegDeliveryArgs(sourcePath, deliveryPath, videoRules))
      await runFfmpeg(ffmpegPosterArgs(deliveryPath, posterPath))
    } catch {
      return { ok: false, code: 'decode', error: 'Could not decode that video.' }
    }

    const delivery = await readFile(deliveryPath)
    const posterPng = await readFile(posterPath)
    const deliveryProbe = (await probeVideoFile(deliveryPath)) ?? probed
    const posterMeta = await sharp(posterPng).metadata()
    const reserved = new Set<string>()
    const filename = await input.ports.claimKey(safeUploadName(input.name), reserved)
    const visibility = input.ports.visibility ?? 'public'
    const original = await input.ports.storage.put({
      key: joinStorageKey(input.ports.keyPrefix, filename),
      body: delivery,
      mimeType: VIDEO_DELIVERY_MIME,
      visibility,
    })
    written.push(original.key)

    const rendered = await renderMediaDerivatives({
      buffer: posterPng,
      mimeType: 'image/png',
      basename: stemOf(filename),
      rules,
    })
    const storedSizes = []
    for (const derivative of rendered) {
      const derivName = await input.ports.claimKey(derivative.filename, reserved)
      const put = await input.ports.storage.put({
        key: derivativeStorageKey(input.ports.keyPrefix, derivName),
        body: derivative.buffer,
        mimeType: derivative.mimeType,
        visibility,
      })
      written.push(put.key)
      storedSizes.push({
        name: derivative.name,
        url: put.url,
        path: put.key,
        filename: derivName,
        width: derivative.width,
        height: derivative.height,
        mimeType: derivative.mimeType,
        filesize: derivative.buffer.length,
      })
    }

    if (!storedSizes.some((entry) => entry.name === 'thumbnail')) {
      await deleteKeys(input.ports.storage, written)
      return { ok: false, code: 'decode', error: 'Could not write a video poster.' }
    }

    return {
      ok: true,
      file: {
        filename,
        path: original.key,
        url: original.url,
        mimeType: VIDEO_DELIVERY_MIME,
        filesize: delivery.length,
        width: deliveryProbe.width ?? posterMeta.width ?? probed.width,
        height: deliveryProbe.height ?? posterMeta.height ?? probed.height,
        durationMs: deliveryProbe.durationMs,
        sizes: sizesFromStored(storedSizes),
      },
    }
  } catch {
    await deleteKeys(input.ports.storage, written)
    return { ok: false, code: 'store', error: 'Could not store that video.' }
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {})
  }
}

export { VIDEO_DELIVERY_MIME }
