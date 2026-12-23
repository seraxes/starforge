/**
 * Local disk → S3/Spaces media backfill.
 * Uploads keys present under `/media` that are missing from the bucket.
 * Does not require STARFORGE_MEDIA_STORAGE=s3 (uses S3_* directly).
 */

import {
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3'
import { readdir, readFile, rm, stat } from 'node:fs/promises'
import path from 'node:path'

import type { MediaSizesJson } from './media-record'
import { isPrivateFormMedia } from './privacy'
import {
  readS3MediaEnv,
  type S3MediaEnvConfig,
  type S3ObjectAcl,
} from './storage/env'
import { mediaDiskPath, mediaDiskRoot } from './storage/local'
import { assertSafeMediaKey } from './storage-key'

export type MediaSyncKeyPlan = {
  upload: string[]
  skip: string[]
  bucketOnly: string[]
}

export type MediaSyncOptions = {
  apply: boolean
  deleteLocal: boolean
  /** Keys that must use private ACL (from sf_media_assets + forms heuristic). */
  privateKeys: ReadonlySet<string>
  /** Optional progress logger. */
  log?: (line: string) => void
}

export type MediaSyncResult = {
  upload: number
  skip: number
  bucketOnly: number
  uploaded: number
  deletedLocal: number
  failed: number
}

const SIZE_NAMES = ['thumbnail', 'card', 'large'] as const

const MIME_BY_EXT: Record<string, string> = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.svgz': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.json': 'application/json',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.qt': 'video/quicktime',
}

/** Diff local keys vs bucket keys. Existence only — no size/ETag compare. */
export function planMediaSyncKeys(
  localKeys: Iterable<string>,
  bucketKeys: Iterable<string>,
): MediaSyncKeyPlan {
  const local = new Set<string>()
  for (const key of localKeys) {
    const trimmed = String(key ?? '').trim()
    if (trimmed) local.add(trimmed)
  }
  const bucket = new Set<string>()
  for (const key of bucketKeys) {
    const trimmed = String(key ?? '').trim()
    if (trimmed) bucket.add(trimmed)
  }

  const upload: string[] = []
  const skip: string[] = []
  for (const key of [...local].sort()) {
    if (bucket.has(key)) skip.push(key)
    else upload.push(key)
  }

  const bucketOnly: string[] = []
  for (const key of [...bucket].sort()) {
    if (!local.has(key)) bucketOnly.push(key)
  }

  return { upload, skip, bucketOnly }
}

export function mimeTypeForMediaKey(key: string): string {
  const ext = path.extname(key).toLowerCase()
  return MIME_BY_EXT[ext] || 'application/octet-stream'
}

/**
 * Private when the key is in the DB private set, or under a `forms/` prefix.
 * Otherwise use the env default ACL.
 */
export function resolveObjectAcl(
  key: string,
  privateKeys: ReadonlySet<string>,
  defaultAcl: S3ObjectAcl,
): S3ObjectAcl {
  if (privateKeys.has(key)) return 'private'
  if (key === 'forms' || key.startsWith('forms/')) return 'private'
  return defaultAcl
}

type PlacementLike = {
  path?: string | null
  filename?: string | null
  folder?: string | null
  private?: boolean | null
  sizes?: MediaSizesJson | null
}

/** Collect storage keys that must stay private when uploaded. */
export function collectPrivateKeysFromPlacements(rows: Iterable<PlacementLike>): Set<string> {
  const out = new Set<string>()
  for (const row of rows) {
    if (!isPrivateFormMedia(row)) continue
    const pathKey = (row.path || row.filename || '').trim()
    if (pathKey) out.add(pathKey)
    for (const name of SIZE_NAMES) {
      const entry = row.sizes?.[name]
      const deriv = (entry?.path || entry?.filename || '').trim()
      if (deriv) out.add(deriv)
    }
  }
  return out
}

/** Recursive walk of `/media` → relative posix keys. Skips directories and dotfiles. */
export async function listLocalMediaKeys(rootDir = mediaDiskRoot()): Promise<string[]> {
  const root = path.resolve(rootDir)
  const keys: string[] = []

  async function walk(dir: string): Promise<void> {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        await walk(abs)
        continue
      }
      if (!entry.isFile()) continue
      const rel = path.relative(root, abs)
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue
      const key = rel.split(path.sep).join('/')
      try {
        keys.push(assertSafeMediaKey(key))
      } catch {
        // Skip unsafe relative paths.
      }
    }
  }

  await walk(root)
  return keys.sort()
}

export function createMediaSyncS3Client(config: S3MediaEnvConfig): S3Client {
  const opts: S3ClientConfig = {
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  }
  return new S3Client(opts)
}

/** Paginate ListObjectsV2 for every key in the media bucket. */
export async function listBucketMediaKeys(
  client: S3Client,
  bucket: string,
): Promise<string[]> {
  const keys: string[] = []
  let token: string | undefined
  do {
    const out = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        ContinuationToken: token,
      }),
    )
    for (const obj of out.Contents ?? []) {
      const key = (obj.Key ?? '').trim()
      if (!key || key.endsWith('/')) continue
      try {
        keys.push(assertSafeMediaKey(key))
      } catch {
        // Skip keys that violate MediaStorage key rules.
      }
    }
    token = out.IsTruncated ? out.NextContinuationToken : undefined
  } while (token)
  return keys.sort()
}

async function headExists(client: S3Client, bucket: string, key: string): Promise<boolean> {
  try {
    await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
    return true
  } catch {
    return false
  }
}

/**
 * Plan (and optionally apply) local → bucket sync.
 * Dry-run when `apply` is false. `--delete-local` is ignored without `apply`.
 */
export async function runMediaSyncS3(options: MediaSyncOptions): Promise<MediaSyncResult> {
  const log = options.log ?? (() => {})
  const { config, missing } = readS3MediaEnv()
  if (!config) {
    throw new Error(`S3/Spaces needs env: ${missing.join(', ')}.`)
  }

  const localKeys = await listLocalMediaKeys()
  const client = createMediaSyncS3Client(config)
  const bucketKeys = await listBucketMediaKeys(client, config.bucket)
  const plan = planMediaSyncKeys(localKeys, bucketKeys)

  log(`local: ${localKeys.length}  bucket: ${bucketKeys.length}`)
  log(`upload: ${plan.upload.length}  skip: ${plan.skip.length}  bucket-only: ${plan.bucketOnly.length}`)

  const result: MediaSyncResult = {
    upload: plan.upload.length,
    skip: plan.skip.length,
    bucketOnly: plan.bucketOnly.length,
    uploaded: 0,
    deletedLocal: 0,
    failed: 0,
  }

  if (!options.apply) {
    for (const key of plan.upload) log(`upload\t${key}`)
    for (const key of plan.skip) log(`skip\t${key}`)
    for (const key of plan.bucketOnly) log(`bucket-only\t${key}`)
    return result
  }

  for (const key of plan.upload) {
    try {
      const safe = assertSafeMediaKey(key)
      const abs = mediaDiskPath(safe)
      const body = await readFile(abs)
      const acl = resolveObjectAcl(safe, options.privateKeys, config.acl)
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: safe,
          Body: body,
          ContentType: mimeTypeForMediaKey(safe),
          ACL: acl,
        }),
      )
      const ok = await headExists(client, config.bucket, safe)
      if (!ok) {
        result.failed += 1
        log(`fail\t${safe}\tHeadObject missing after put`)
        continue
      }
      result.uploaded += 1
      log(`uploaded\t${safe}\tacl=${acl}`)

      if (options.deleteLocal) {
        await rm(abs, { force: true })
        result.deletedLocal += 1
        log(`deleted-local\t${safe}`)
      }
    } catch (err) {
      result.failed += 1
      const message = err instanceof Error ? err.message : String(err)
      log(`fail\t${key}\t${message}`)
    }
  }

  for (const key of plan.bucketOnly) log(`bucket-only\t${key}`)
  return result
}

/** True when `/media` exists as a directory (empty is fine). */
export async function localMediaRootExists(): Promise<boolean> {
  try {
    const info = await stat(mediaDiskRoot())
    return info.isDirectory()
  } catch {
    return false
  }
}

export function mediaS3SyncSummary(result: MediaSyncResult): {
  ok: boolean
  message?: string
  error?: string
} {
  if (result.failed > 0) {
    return {
      ok: false,
      error: `Uploaded ${result.uploaded}. Skipped ${result.skip} already in the bucket. Failed ${result.failed}.`,
    }
  }
  if (result.uploaded === 0) {
    return {
      ok: true,
      message:
        result.skip === 0
          ? 'No local media files to sync.'
          : `Already synced: ${result.skip} local file${result.skip === 1 ? '' : 's'} ${result.skip === 1 ? 'is' : 'are'} already in the bucket.`,
    }
  }
  return {
    ok: true,
    message: `Uploaded ${result.uploaded}. Skipped ${result.skip} already in the bucket.`,
  }
}
