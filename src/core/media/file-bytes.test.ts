import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { respondMediaFile } from './file-bytes'
import { localMediaStorage } from './storage/local'
import type { MediaStorage } from './storage/types'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const BODY = Buffer.from('Starforge')

function denyStorage(): MediaStorage {
  const fail = async () => {
    throw new Error('denied gate must not read storage')
  }
  return {
    info: () => localMediaStorage.info(),
    put: fail,
    delete: fail,
    read: fail,
    readRange: fail,
    exists: fail,
    setVisibility: fail,
  }
}

async function withStoredFile(
  run: (key: string) => Promise<void>,
): Promise<void> {
  const key = `general/sf-range-${randomUUID()}.bin`
  await localMediaStorage.put({
    key,
    body: BODY,
    mimeType: 'application/octet-stream',
  })
  try {
    await run(key)
  } finally {
    await localMediaStorage.delete(key)
  }
}

describe('local MediaStorage readRange', () => {
  it('returns the first two bytes of a stored file', async () => {
    await withStoredFile(async (key) => {
      const ranged = await localMediaStorage.readRange(key, {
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
    })
  })

  it('marks a range past the end unsatisfiable', async () => {
    await withStoredFile(async (key) => {
      const ranged = await localMediaStorage.readRange(key, {
        kind: 'start-end',
        start: BODY.byteLength,
        end: BODY.byteLength + 1,
      })
      assert.deepEqual(ranged, {
        ok: false,
        reason: 'unsatisfiable',
        size: BODY.byteLength,
      })
    })
  })
})

describe('respondMediaFile Range serve', () => {
  it('returns 206 and those two bytes for Range bytes=0-1', async () => {
    await withStoredFile(async (key) => {
      const res = await respondMediaFile({
        access: { kind: 'allow', restricted: false, chatAllow: false },
        storage: localMediaStorage,
        key,
        mimeType: 'application/octet-stream',
        filename: 'clip.bin',
        rangeHeader: 'bytes=0-1',
      })
      assert.equal(res.status, 206)
      assert.equal(res.headers.get('Accept-Ranges'), 'bytes')
      assert.equal(
        res.headers.get('Content-Range'),
        `bytes 0-1/${BODY.byteLength}`,
      )
      const bytes = Buffer.from(await res.arrayBuffer())
      assert.equal(bytes.byteLength, 2)
      assert.equal(bytes.toString(), 'St')
    })
  })

  it('returns 416 when the range starts past the end', async () => {
    await withStoredFile(async (key) => {
      const res = await respondMediaFile({
        access: { kind: 'allow', restricted: false, chatAllow: false },
        storage: localMediaStorage,
        key,
        mimeType: 'application/octet-stream',
        filename: 'clip.bin',
        rangeHeader: `bytes=${BODY.byteLength}-`,
      })
      assert.equal(res.status, 416)
      assert.equal(
        res.headers.get('Content-Range'),
        `bytes */${BODY.byteLength}`,
      )
    })
  })

  it('uses public cache only when the allow is unrestricted', async () => {
    await withStoredFile(async (key) => {
      const open = await respondMediaFile({
        access: { kind: 'allow', restricted: false, chatAllow: false },
        storage: localMediaStorage,
        key,
        mimeType: 'application/octet-stream',
        filename: 'clip.bin',
        rangeHeader: null,
      })
      assert.equal(open.status, 200)
      assert.equal(
        open.headers.get('Cache-Control'),
        'public, max-age=31536000, immutable',
      )

      const held = await respondMediaFile({
        access: { kind: 'allow', restricted: true, chatAllow: false },
        storage: localMediaStorage,
        key,
        mimeType: 'application/octet-stream',
        filename: 'clip.bin',
        rangeHeader: null,
      })
      assert.equal(held.status, 200)
      assert.equal(held.headers.get('Cache-Control'), 'private, no-store')
    })
  })

  it('404s a denied gate even when Range is present', async () => {
    const res = await respondMediaFile({
      access: { kind: 'deny' },
      storage: denyStorage(),
      key: 'general/secret.bin',
      mimeType: 'application/octet-stream',
      filename: 'secret.bin',
      rangeHeader: 'bytes=0-1',
    })
    assert.equal(res.status, 404)
  })
})

describe('media file route Range gates', () => {
  it('runs Chat and Social gates before Range bytes, and still 404s a deny', () => {
    const fileRoute = readFileSync(
      join(root, 'src/app/api/media/file/[...key]/route.ts'),
      'utf8',
    )
    const chatDeny = fileRoute.indexOf("chatGate.kind === 'deny'")
    const socialDeny = fileRoute.indexOf('if (!gate.allow)')
    const rangeAt = fileRoute.indexOf('rangeHeader: req.headers.get')
    const respondAt = fileRoute.indexOf('respondMediaFile(')
    assert.ok(chatDeny > 0 && socialDeny > chatDeny && respondAt > socialDeny)
    assert.ok(rangeAt > socialDeny)
    assert.match(fileRoute, /chatGate\.kind === 'deny'[\s\S]*mediaNotFoundResponse/)
    assert.match(fileRoute, /if \(!gate\.allow\)[\s\S]*mediaNotFoundResponse/)
    assert.match(fileRoute, /gateChatMediaServe/)
    assert.match(fileRoute, /gateSocialMediaServe/)
  })
})
