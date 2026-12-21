import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  GetObjectCommand,
  HeadObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3'

import { createS3MediaStorage } from './s3'

const BODY = Buffer.from('Starforge')
const KEY = 'general/clip.bin'

type FakeS3Error = Error & {
  name: string
  $metadata?: { httpStatusCode?: number }
}

function s3Error(name: string, status: number): FakeS3Error {
  const error = new Error(name) as FakeS3Error
  error.name = name
  error.$metadata = { httpStatusCode: status }
  return error
}

function parseRange(
  header: string | undefined,
  size: number,
): { start: number; end: number } | 'unsatisfiable' | null {
  if (!header) return null
  const suffix = /^bytes=-(\d+)$/.exec(header)
  if (suffix) {
    const n = Number(suffix[1])
    if (!n || size <= 0) return 'unsatisfiable'
    const length = Math.min(n, size)
    return { start: size - length, end: size - 1 }
  }
  const startEnd = /^bytes=(\d+)-(\d+)$/.exec(header)
  if (startEnd) {
    const start = Number(startEnd[1])
    const end = Number(startEnd[2])
    if (start >= size) return 'unsatisfiable'
    return { start, end: Math.min(end, size - 1) }
  }
  const startOpen = /^bytes=(\d+)-$/.exec(header)
  if (startOpen) {
    const start = Number(startOpen[1])
    if (start >= size) return 'unsatisfiable'
    return { start, end: size - 1 }
  }
  return null
}

function fakeClient(objects: Map<string, Buffer>): Pick<S3Client, 'send'> {
  return {
    send: (async (command: GetObjectCommand | HeadObjectCommand) => {
      const key = String(command.input.Key || '')
      const body = objects.get(key)
      if (command instanceof HeadObjectCommand) {
        if (!body) throw s3Error('NotFound', 404)
        return { ContentLength: body.byteLength, ContentType: 'video/mp4' }
      }
      if (command instanceof GetObjectCommand) {
        if (!body) throw s3Error('NoSuchKey', 404)
        const ranged = parseRange(command.input.Range, body.byteLength)
        if (ranged === 'unsatisfiable') throw s3Error('InvalidRange', 416)
        const slice = ranged ? body.subarray(ranged.start, ranged.end + 1) : body
        return {
          Body: {
            transformToByteArray: async () => new Uint8Array(slice),
          },
          ContentType: 'video/mp4',
          ContentLength: slice.byteLength,
          ContentRange: ranged
            ? `bytes ${ranged.start}-${ranged.end}/${body.byteLength}`
            : undefined,
        }
      }
      throw new Error('unexpected S3 command')
    }) as S3Client['send'],
  }
}

async function withS3Env(run: () => Promise<void>): Promise<void> {
  const keys = [
    'S3_ENDPOINT',
    'S3_BUCKET',
    'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY',
    'S3_REGION',
  ] as const
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  process.env.S3_ENDPOINT = 'https://s3.example.test'
  process.env.S3_BUCKET = 'media'
  process.env.S3_ACCESS_KEY_ID = 'test-key'
  process.env.S3_SECRET_ACCESS_KEY = 'test-secret'
  process.env.S3_REGION = 'us-east-1'
  try {
    await run()
  } finally {
    for (const key of keys) {
      const value = previous[key]
      if (value == null) delete process.env[key]
      else process.env[key] = value
    }
  }
}

describe('S3 MediaStorage readRange', () => {
  it('returns the first two bytes of a stored object', async () => {
    await withS3Env(async () => {
      const storage = createS3MediaStorage(
        fakeClient(new Map([[KEY, BODY]])),
      )
      const ranged = await storage.readRange(KEY, {
        kind: 'start-end',
        start: 0,
        end: 1,
      })
      assert.equal(ranged.ok, true)
      if (!ranged.ok) return
      assert.equal(ranged.body.toString(), 'St')
      assert.equal(ranged.start, 0)
      assert.equal(ranged.end, 1)
      assert.equal(ranged.size, BODY.byteLength)
      assert.equal(ranged.mimeType, 'video/mp4')
    })
  })

  it('marks a range past the end unsatisfiable', async () => {
    await withS3Env(async () => {
      const storage = createS3MediaStorage(
        fakeClient(new Map([[KEY, BODY]])),
      )
      const ranged = await storage.readRange(KEY, {
        kind: 'start-open',
        start: BODY.byteLength,
      })
      assert.deepEqual(ranged, {
        ok: false,
        reason: 'unsatisfiable',
        size: BODY.byteLength,
      })
    })
  })
})
