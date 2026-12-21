/**
 * ffmpeg / ffprobe ready probe for Media Settings and video ingest.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'
import sharp from 'sharp'

import { applyMediaPipelineRules } from './apply-pipeline'
import { ffmpegReady, ffmpegReadyLabel, resolveFfmpegBins } from './ffmpeg'
import { DEFAULT_MEDIA_PIPELINE_RULES } from './pipeline'
import type { MediaPutInput, MediaPutResult } from './storage/types'
import { sniffVideoMime } from './video-sniff'
import { runAdminVideoIngest } from './video-ingest-run'

type MemoryBlob = { body: Buffer; mimeType: string }

function memoryPorts() {
  const blobs = new Map<string, MemoryBlob>()
  return {
    blobs,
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
        reserved.add(preferred)
        return preferred
      },
      rules: DEFAULT_MEDIA_PIPELINE_RULES,
      videoRules: DEFAULT_MEDIA_PIPELINE_RULES.video,
      keyPrefix: 'general',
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

function missingFfmpegEnv(): NodeJS.ProcessEnv {
  const missing = path.join(tmpdir(), `sf-missing-ffmpeg-${Date.now()}`)
  return {
    ...process.env,
    FFMPEG_PATH: missing,
    FFPROBE_PATH: missing,
  }
}

function ffmpegBinaryOnPath(): string | null {
  const finder = process.platform === 'win32' ? 'where.exe' : 'which'
  const result = spawnSync(finder, ['ffmpeg'], { encoding: 'utf8', windowsHide: true })
  if (result.status !== 0) return null
  const line = (result.stdout || '')
    .split(/\r?\n/)
    .map((row) => row.trim())
    .find(Boolean)
  return line || null
}

async function tinyJpeg(): Promise<Buffer> {
  return sharp({
    create: {
      width: 40,
      height: 30,
      channels: 3,
      background: { r: 200, g: 120, b: 80 },
    },
  })
    .jpeg()
    .toBuffer()
}

describe('ffmpeg ready', () => {
  it('success: ffmpeg on PATH reports ready for Settings', async () => {
    assert.equal(await ffmpegReady(), true)
    assert.equal(ffmpegReadyLabel(true), 'ready')
    const bins = resolveFfmpegBins()
    assert.match(bins.ffmpeg, /ffmpeg/i)
    assert.match(bins.ffprobe, /ffprobe/i)
  })

  it('success: FFMPEG_PATH reports ready when PATH has no ffmpeg', async () => {
    assert.equal(await ffmpegReady(), true)
    const binary = ffmpegBinaryOnPath()
    assert.ok(binary)
    const dir = path.dirname(binary!)
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      PATH: '',
      Path: '',
      FFMPEG_PATH: dir,
      FFPROBE_PATH: '',
    }
    const bins = resolveFfmpegBins(env)
    assert.equal(path.dirname(bins.ffmpeg), dir)
    assert.equal(await ffmpegReady(env), true)
    assert.equal(ffmpegReadyLabel(await ffmpegReady(env)), 'ready')
  })

  it('failure: missing ffmpeg reports missing, refuses video, and still stores an image', async () => {
    const env = missingFfmpegEnv()
    assert.equal(await ffmpegReady(env), false)
    assert.equal(ffmpegReadyLabel(false), 'missing')

    const clip = mp4FtypBytes()
    assert.equal(sniffVideoMime(clip), 'video/mp4')
    const mem = memoryPorts()
    const refused = await runAdminVideoIngest({
      bytes: clip,
      mime: 'video/mp4',
      name: 'clip.mp4',
      size: clip.length,
      ports: {
        ...mem.ports,
        ffmpegReady: () => ffmpegReady(env),
      },
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.equal(refused.code, 'ffmpeg')
    assert.equal(mem.blobs.size, 0)

    const jpeg = await tinyJpeg()
    const processed = await applyMediaPipelineRules({
      buffer: jpeg,
      mimeType: 'image/jpeg',
      purpose: 'photo',
    })
    assert.equal(processed.mimetype, 'image/webp')
    await mem.ports.storage.put({
      key: 'general/photo.webp',
      body: processed.data,
      mimeType: processed.mimetype,
    })
    const stored = mem.blobs.get('general/photo.webp')
    assert.ok(stored)
    assert.equal(stored?.mimeType, 'image/webp')
    assert.equal(stored!.body.subarray(0, 4).toString('ascii'), 'RIFF')
    assert.equal(stored!.body.subarray(8, 12).toString('ascii'), 'WEBP')
  })

  it('failure: a missing FFMPEG_PATH directory is not ready', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'sf-empty-ffmpeg-'))
    try {
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        FFMPEG_PATH: dir,
        FFPROBE_PATH: dir,
      }
      assert.equal(await ffmpegReady(env), false)
      assert.equal(ffmpegReadyLabel(await ffmpegReady(env)), 'missing')
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => {})
    }
  })
})
