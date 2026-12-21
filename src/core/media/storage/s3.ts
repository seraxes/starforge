import 'server-only'

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectAclCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

import {
  parseMediaContentRange,
  resolveMediaByteRange,
  s3RangeHeader,
} from '../byte-range'
import { encodeStorageKeyPath, mediaPublicFileUrl } from '../storage-key'
import { isS3MediaStorageSelected, readS3MediaEnv, type S3MediaEnvConfig } from './env'
import { assertSafeMediaKey } from './local'
import type {
  MediaByteRangeRequest,
  MediaPutInput,
  MediaPutResult,
  MediaRangeReadOutcome,
  MediaReadResult,
  MediaStorage,
  MediaStorageInfo,
} from './types'

function s3ErrorName(error: unknown): string {
  if (!error || typeof error !== 'object') return ''
  const name = 'name' in error ? String(error.name || '') : ''
  const code = 'Code' in error ? String((error as { Code?: unknown }).Code || '') : ''
  return name || code
}

function s3ErrorStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object' || !('$metadata' in error)) return null
  const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata
    ?.httpStatusCode
  return typeof status === 'number' ? status : null
}

function isS3Missing(error: unknown): boolean {
  const name = s3ErrorName(error)
  if (name === 'NoSuchKey' || name === 'NotFound' || name === 'NoSuchBucket') {
    return true
  }
  return s3ErrorStatus(error) === 404
}

function isS3InvalidRange(error: unknown): boolean {
  const name = s3ErrorName(error)
  if (name === 'InvalidRange') return true
  return s3ErrorStatus(error) === 416
}

function objectUrl(config: S3MediaEnvConfig, key: string): string {
  const encoded = encodeStorageKeyPath(key)
  if (config.publicBaseUrl) return `${config.publicBaseUrl.replace(/\/$/, '')}/${encoded}`
  return `${config.endpoint.replace(/\/$/, '')}/${config.bucket}/${encoded}`
}

function appFileUrl(key: string): string {
  return mediaPublicFileUrl(key)
}

/**
 * Spaces/S3 MediaStorage adapter — selected when `STARFORGE_MEDIA_STORAGE=s3`.
 * Writes use `@aws-sdk/client-s3` directly. The Payload storage plugin is not called.
 */
export function createS3MediaStorage(
  clientOverride?: Pick<S3Client, 'send'>,
): MediaStorage {
  let client: S3Client | null = null

  function requireConfig(): S3MediaEnvConfig {
    const { config, missing } = readS3MediaEnv()
    if (!config) {
      throw new Error(
        `S3/Spaces needs env: ${missing.join(', ')}. Set them in .env or unset STARFORGE_MEDIA_STORAGE (local disk).`,
      )
    }
    return config
  }

  function s3(): { client: Pick<S3Client, 'send'>; config: S3MediaEnvConfig } {
    const config = requireConfig()
    if (clientOverride) {
      return { client: clientOverride, config }
    }
    if (!client) {
      client = new S3Client({
        endpoint: config.endpoint,
        region: config.region,
        forcePathStyle: config.forcePathStyle,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      })
    }
    return { client, config }
  }

  return {
    info(): MediaStorageInfo {
      if (!isS3MediaStorageSelected()) {
        return {
          kind: 's3',
          label: 'S3 / Spaces',
          ready: false,
          detail: 'Set STARFORGE_MEDIA_STORAGE=s3 to select this adapter.',
        }
      }

      const { config, missing } = readS3MediaEnv()
      if (!config) {
        return {
          kind: 's3',
          label: 'S3 / Spaces',
          ready: false,
          detail: `S3/Spaces needs env: ${missing.join(', ')}. Set them in .env or Chrome → Environment, or unset STARFORGE_MEDIA_STORAGE (local disk).`,
        }
      }

      const where = config.publicBaseUrl
        ? config.publicBaseUrl
        : `${config.endpoint}/${config.bucket}`

      return {
        kind: 's3',
        label: 'S3 / Spaces',
        ready: true,
        detail: `Bucket ${config.bucket} (${config.region}) → ${where}. ACL ${config.acl}.`,
      }
    },

    async put(input: MediaPutInput): Promise<MediaPutResult> {
      const key = assertSafeMediaKey(input.key)
      const { client: s3client, config } = s3()
      const acl = input.visibility === 'private' ? 'private' : config.acl
      await s3client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: input.body,
          ContentType: input.mimeType || 'application/octet-stream',
          ACL: acl,
        }),
      )
      // Private objects must not publish a guessable CDN URL.
      const url = acl === 'private' ? appFileUrl(key) : objectUrl(config, key)
      return { key, url }
    },

    async setVisibility(key: string, visibility: 'public' | 'private'): Promise<string> {
      const safe = assertSafeMediaKey(key)
      const { client: s3client, config } = s3()
      const acl = visibility === 'private' ? 'private' : config.acl
      await s3client.send(
        new PutObjectAclCommand({
          Bucket: config.bucket,
          Key: safe,
          ACL: acl,
        }),
      )
      return acl === 'private' ? appFileUrl(safe) : objectUrl(config, safe)
    },

    async delete(key: string): Promise<void> {
      const safe = assertSafeMediaKey(key)
      const { client: s3client, config } = s3()
      await s3client.send(
        new DeleteObjectCommand({
          Bucket: config.bucket,
          Key: safe,
        }),
      )
    },

    async exists(key: string): Promise<boolean> {
      try {
        const safe = assertSafeMediaKey(key)
        const { client: s3client, config } = s3()
        await s3client.send(
          new HeadObjectCommand({
            Bucket: config.bucket,
            Key: safe,
          }),
        )
        return true
      } catch {
        return false
      }
    },

    async read(key: string): Promise<MediaReadResult | null> {
      try {
        const safe = assertSafeMediaKey(key)
        const { client: s3client, config } = s3()
        const out = await s3client.send(
          new GetObjectCommand({
            Bucket: config.bucket,
            Key: safe,
          }),
        )
        const bytes = await out.Body?.transformToByteArray()
        if (!bytes) return null
        return {
          body: Buffer.from(bytes),
          mimeType: out.ContentType ?? null,
        }
      } catch {
        return null
      }
    },

    async readRange(
      key: string,
      range: MediaByteRangeRequest,
    ): Promise<MediaRangeReadOutcome> {
      try {
        const safe = assertSafeMediaKey(key)
        const { client: s3client, config } = s3()
        try {
          const out = await s3client.send(
            new GetObjectCommand({
              Bucket: config.bucket,
              Key: safe,
              Range: s3RangeHeader(range),
            }),
          )
          const bytes = await out.Body?.transformToByteArray()
          if (!bytes) return { ok: false, reason: 'missing' }
          const parsed = parseMediaContentRange(out.ContentRange)
          let size = parsed?.size ?? out.ContentLength ?? bytes.byteLength
          if (!parsed) {
            const head = await s3client.send(
              new HeadObjectCommand({
                Bucket: config.bucket,
                Key: safe,
              }),
            )
            size = head.ContentLength ?? size
          }
          const resolved =
            parsed ??
            resolveMediaByteRange(range, size) ?? {
              start: 0,
              end: Math.max(bytes.byteLength - 1, 0),
            }
          return {
            ok: true,
            body: Buffer.from(bytes),
            mimeType: out.ContentType ?? null,
            start: resolved.start,
            end: resolved.end,
            size,
          }
        } catch (error) {
          if (isS3InvalidRange(error)) {
            try {
              const head = await s3client.send(
                new HeadObjectCommand({
                  Bucket: config.bucket,
                  Key: safe,
                }),
              )
              return {
                ok: false,
                reason: 'unsatisfiable',
                size: head.ContentLength ?? 0,
              }
            } catch (headError) {
              if (isS3Missing(headError)) return { ok: false, reason: 'missing' }
              return { ok: false, reason: 'missing' }
            }
          }
          if (isS3Missing(error)) return { ok: false, reason: 'missing' }
          return { ok: false, reason: 'missing' }
        }
      } catch {
        return { ok: false, reason: 'missing' }
      }
    },
  }
}
