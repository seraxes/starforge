/**
 * Where a media blob currently lives (local disk and/or S3).
 * Used by the Media library to show Local / S3 / both / missing chips.
 */
import 'server-only'

import {
  HeadObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

import { readS3MediaEnv } from './storage/env'
import { localMediaStorage } from './storage/local'
import { assertSafeMediaKey } from './storage-key'
import {
  mediaStorageLocationKind,
  type MediaBlobPresence,
  type MediaStorageLocationKind,
} from './storage-location-label'

export type { MediaBlobPresence, MediaStorageLocationKind }
export { mediaStorageLocationKind }

const S3_PROBE_CONCURRENCY = 8

function createProbeS3Client(): { client: S3Client; bucket: string } | null {
  const { config } = readS3MediaEnv()
  if (!config) return null
  return {
    bucket: config.bucket,
    client: new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    }),
  }
}

async function headS3(
  client: S3Client,
  bucket: string,
  key: string,
): Promise<boolean> {
  try {
    await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
    return true
  } catch {
    return false
  }
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  async function worker() {
    while (next < items.length) {
      const i = next
      next += 1
      out[i] = await fn(items[i]!)
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, Math.max(items.length, 1)) }, () =>
    worker(),
  )
  await Promise.all(workers)
  return out
}

/**
 * Probe local disk (always) and S3 (when credentials are complete) for each key.
 * Keys that fail assertSafeMediaKey are reported as missing on both.
 */
export async function probeMediaStorageLocations(
  keys: Iterable<string>,
): Promise<Map<string, MediaBlobPresence>> {
  const unique: string[] = []
  const seen = new Set<string>()
  for (const raw of keys) {
    const key = String(raw ?? '').trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    unique.push(key)
  }

  const s3 = createProbeS3Client()
  const result = new Map<string, MediaBlobPresence>()

  await mapPool(unique, S3_PROBE_CONCURRENCY, async (key) => {
    let safe: string
    try {
      safe = assertSafeMediaKey(key)
    } catch {
      result.set(key, { local: false, s3: false, s3Probed: Boolean(s3) })
      return
    }

    const local = await localMediaStorage.exists(safe)
    const remote = s3 ? await headS3(s3.client, s3.bucket, safe) : false
    result.set(key, {
      local,
      s3: remote,
      s3Probed: Boolean(s3),
    })
  })

  return result
}

/** Resolve storage keys for library docs (path preferred, then filename). */
export function mediaDocStorageKey(doc: {
  path?: string | null
  filename?: string | null
}): string | null {
  const path = (doc.path ?? '').trim()
  if (path) {
    try {
      return assertSafeMediaKey(path)
    } catch {
      return null
    }
  }
  const filename = (doc.filename ?? '').trim()
  if (!filename || filename.includes('/') || filename.includes('\\')) return null
  try {
    return assertSafeMediaKey(filename)
  } catch {
    return null
  }
}
