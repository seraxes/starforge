import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import { ffmpegReady, resolveFfmpegBins } from './ffmpeg'
import { DEFAULT_MEDIA_PIPELINE_RULES } from './pipeline'
import type { MediaPutInput, MediaPutResult } from './storage/types'
import { sniffVideoMime } from './video-sniff'
import { runAdminVideoIngest } from './video-ingest-run'

type MemoryBlob = { body: Buffer; mimeType: string }

function memoryPorts() {
  const blobs = new Map<string, MemoryBlob>()
  const rows: Array<{ mimeType: string; sizes: unknown; durationMs: number }> = []
  return {
    blobs,
    rows,
    ports: {
      storage: {
        async put(input: MediaPutInput): Promise<MediaPutResult> {
          blobs.set(input.key, { body: Buffer.from(input.body), mimeType: input.mimeType })
          return { key: input.key, url: `/api/media/file/${input.key}` }
        },
        async delete(key: string): Promise<void> {
          blobs.delete(key)
        },
      },
      async claimKey(preferred: string, reserved: Set<string>): Promise<string> {
        let name = preferred
        let n = 1
        while (reserved.has(name) || [...blobs.keys()].some((key) => key.endsWith(`/${name}`))) {
          const dot = preferred.lastIndexOf('.')
          name =
            dot > 0
              ? `${preferred.slice(0, dot)}-${n}${preferred.slice(dot)}`
              : `${preferred}-${n}`
          n += 1
        }
        reserved.add(name)
        return name
      },
      rules: DEFAULT_MEDIA_PIPELINE_RULES,
      videoRules: DEFAULT_MEDIA_PIPELINE_RULES.video,
      keyPrefix: 'general',
    },
    insert(file: { mimeType: string; sizes: unknown; durationMs: number }) {
      rows.push(file)
    },
  }
}

/** Minimal MP4 `ftyp` so sniff can pass without spawning ffmpeg. */
function mp4FtypBytes(): Buffer {
  const compatible = ['isom', 'iso2', 'mp41']
  const size = 16 + compatible.length * 4
  const bytes = Buffer.alloc(size)
  bytes[0] = (size >>> 24) & 0xff
  bytes[1] = (size >>> 16) & 0xff
  bytes[2] = (size >>> 8) & 0xff
  bytes[3] = size & 0xff
  bytes.write('ftyp', 4, 'ascii')
  bytes.write('isom', 8, 'ascii')
  for (let b = 0; b < compatible.length; b += 1) {
    bytes.write(compatible[b]!, 16 + b * 4, 'ascii')
  }
  return bytes
}

async function makeClip(seconds: number): Promise<Buffer> {
  const dir = await mkdtemp(path.join(tmpdir(), 'sf-video-fixture-'))
  const out = path.join(dir, 'clip.mp4')
  const bins = resolveFfmpegBins()
  const result = spawnSync(
    bins.ffmpeg,
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `color=c=black:s=320x240:d=${seconds}`,
      '-f',
      'lavfi',
      '-i',
      'anullsrc=r=44100:cl=mono',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest',
      '-t',
      String(seconds),
      out,
    ],
    { encoding: 'utf8', windowsHide: true },
  )
  try {
    if (result.status !== 0) {
      throw new Error(result.stderr || result.error?.message || 'ffmpeg fixture failed')
    }
    return await readFile(out)
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

describe('admin video ingest', () => {
  it('success: an allowed short MP4 is one row with video/mp4 delivery and a poster', async () => {
    assert.equal(await ffmpegReady(), true)
    const clip = await makeClip(1)
    assert.equal(sniffVideoMime(clip), 'video/mp4')
    const mem = memoryPorts()
    const result = await runAdminVideoIngest({
      bytes: clip,
      mime: 'video/mp4',
      name: 'clip.mp4',
      size: clip.length,
      ports: mem.ports,
    })
    assert.equal(result.ok, true)
    if (!result.ok) return
    mem.insert(result.file)
    assert.equal(mem.rows.length, 1)
    assert.equal(result.file.mimeType, 'video/mp4')
    assert.ok(result.file.durationMs > 0)
    assert.ok(result.file.sizes?.thumbnail?.path)
    const delivery = mem.blobs.get(result.file.path)
    assert.ok(delivery)
    assert.equal(delivery?.mimeType, 'video/mp4')
    assert.equal(sniffVideoMime(delivery!.body), 'video/mp4')
    const posterKey = result.file.sizes?.thumbnail?.path
    assert.ok(posterKey)
    const poster = mem.blobs.get(posterKey!)
    assert.ok(poster)
    assert.equal(poster?.mimeType, 'image/webp')
    assert.equal(poster!.body.subarray(0, 4).toString('ascii'), 'RIFF')
    assert.equal(poster!.body.subarray(8, 12).toString('ascii'), 'WEBP')
  })

  it('failure: MIME mismatch writes no row and leaves no blob', async () => {
    assert.equal(await ffmpegReady(), true)
    const clip = await makeClip(1)
    const mem = memoryPorts()
    const result = await runAdminVideoIngest({
      bytes: clip,
      mime: 'video/webm',
      name: 'clip.mp4',
      size: clip.length,
      ports: mem.ports,
    })
    assert.deepEqual(result.ok, false)
    if (result.ok) return
    assert.equal(result.code, 'mime')
    assert.equal(mem.rows.length, 0)
    assert.equal(mem.blobs.size, 0)
  })

  it('failure: over-duration writes no row and leaves no blob', async () => {
    assert.equal(await ffmpegReady(), true)
    const clip = await makeClip(2)
    const mem = memoryPorts()
    const result = await runAdminVideoIngest({
      bytes: clip,
      mime: 'video/mp4',
      name: 'clip.mp4',
      size: clip.length,
      ports: {
        ...mem.ports,
        videoRules: {
          ...DEFAULT_MEDIA_PIPELINE_RULES.video,
          adminMaxDurationSec: 1,
        },
      },
    })
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.equal(result.code, 'duration')
    assert.equal(mem.rows.length, 0)
    assert.equal(mem.blobs.size, 0)
  })

  it('success: a member clip inside the member cap is video/mp4 delivery', async () => {
    assert.equal(await ffmpegReady(), true)
    const clip = await makeClip(1)
    const mem = memoryPorts()
    const result = await runAdminVideoIngest({
      bytes: clip,
      mime: 'video/mp4',
      name: 'clip.mp4',
      size: clip.length,
      ports: { ...mem.ports, audience: 'member' },
    })
    assert.equal(result.ok, true)
    if (!result.ok) return
    mem.insert(result.file)
    assert.equal(mem.rows.length, 1)
    assert.equal(result.file.mimeType, 'video/mp4')
    assert.ok(clip.length <= DEFAULT_MEDIA_PIPELINE_RULES.video.memberMaxUploadBytes)
  })

  it('failure: a member clip over the member size cap writes no row and leaves no blob', async () => {
    const clip = mp4FtypBytes()
    const mem = memoryPorts()
    const result = await runAdminVideoIngest({
      bytes: clip,
      mime: 'video/mp4',
      name: 'clip.mp4',
      size: DEFAULT_MEDIA_PIPELINE_RULES.video.memberMaxUploadBytes + 1,
      ports: { ...mem.ports, audience: 'member' },
    })
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.equal(result.code, 'size')
    assert.equal(mem.rows.length, 0)
    assert.equal(mem.blobs.size, 0)
  })

  it('failure: missing ffmpeg writes no row and leaves no blob', async () => {
    const clip = mp4FtypBytes()
    assert.equal(sniffVideoMime(clip), 'video/mp4')
    const mem = memoryPorts()
    const result = await runAdminVideoIngest({
      bytes: clip,
      mime: 'video/mp4',
      name: 'clip.mp4',
      size: clip.length,
      ports: {
        ...mem.ports,
        ffmpegReady: async () => false,
      },
    })
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.equal(result.code, 'ffmpeg')
    assert.equal(mem.rows.length, 0)
    assert.equal(mem.blobs.size, 0)
  })
})
