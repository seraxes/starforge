import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { decideVideoUpload, sniffVideoMime } from './video-sniff'
import { DEFAULT_VIDEO_PIPELINE_RULES } from './video-pipeline'

function ftypBytes(major: string, compatible: string[] = []): Uint8Array {
  const brands = [major, ...compatible]
  const size = 16 + compatible.length * 4
  const bytes = new Uint8Array(size)
  bytes[0] = (size >>> 24) & 0xff
  bytes[1] = (size >>> 16) & 0xff
  bytes[2] = (size >>> 8) & 0xff
  bytes[3] = size & 0xff
  bytes[4] = 0x66
  bytes[5] = 0x74
  bytes[6] = 0x79
  bytes[7] = 0x70
  for (let i = 0; i < 4; i += 1) bytes[8 + i] = major.charCodeAt(i)
  for (let b = 0; b < compatible.length; b += 1) {
    for (let i = 0; i < 4; i += 1) {
      bytes[16 + b * 4 + i] = compatible[b]!.charCodeAt(i)
    }
  }
  return bytes
}

const MP4_FTYP = ftypBytes('isom', ['isom', 'iso2', 'mp41'])
const QUICKTIME_FTYP = ftypBytes('qt  ', ['qt  '])
const HEIC_FTYP = ftypBytes('heic', ['mif1', 'heic'])
const FAKE_MP4_BYTES = new TextEncoder().encode('not a video')
const WEBM_BYTES = new Uint8Array([
  0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1f, 0x42, 0x86,
  0x81, 0x01, 0x42, 0xf7, 0x81, 0x01, 0x42, 0xf2, 0x81, 0x04, 0x42, 0xf3, 0x81, 0x08,
  0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d,
])

describe('video sniff', () => {
  it('accepts MP4 ftyp bytes with matching MIME', () => {
    assert.equal(sniffVideoMime(MP4_FTYP), 'video/mp4')
    assert.deepEqual(
      decideVideoUpload({
        mime: 'video/mp4',
        name: 'clip.mp4',
        bytes: MP4_FTYP,
      }),
      { ok: true, mime: 'video/mp4' },
    )
  })

  it('accepts WebM and QuickTime magic bytes with matching MIME', () => {
    assert.equal(sniffVideoMime(WEBM_BYTES), 'video/webm')
    assert.equal(sniffVideoMime(QUICKTIME_FTYP), 'video/quicktime')
    assert.deepEqual(
      decideVideoUpload({
        mime: 'video/webm',
        name: 'clip.webm',
        bytes: WEBM_BYTES,
      }),
      { ok: true, mime: 'video/webm' },
    )
    assert.deepEqual(
      decideVideoUpload({
        mime: 'video/quicktime',
        name: 'clip.mov',
        bytes: QUICKTIME_FTYP,
      }),
      { ok: true, mime: 'video/quicktime' },
    )
  })

  it('refuses a .mp4 whose bytes are not video, a MIME mismatch, and a HEIC ftyp', () => {
    assert.equal(sniffVideoMime(FAKE_MP4_BYTES), null)
    assert.equal(sniffVideoMime(HEIC_FTYP), null)
    assert.deepEqual(
      decideVideoUpload({
        mime: 'video/mp4',
        name: 'clip.mp4',
        bytes: FAKE_MP4_BYTES,
      }),
      { ok: false },
    )
    assert.deepEqual(
      decideVideoUpload({
        mime: 'video/webm',
        name: 'clip.mp4',
        bytes: MP4_FTYP,
      }),
      { ok: false },
    )
    assert.deepEqual(
      decideVideoUpload({
        mime: 'video/mp4',
        name: 'photo.heic',
        bytes: HEIC_FTYP,
      }),
      { ok: false },
    )
  })

  it('refuses a file over the admin byte cap', () => {
    assert.deepEqual(
      decideVideoUpload({
        mime: 'video/mp4',
        name: 'clip.mp4',
        bytes: MP4_FTYP,
        size: DEFAULT_VIDEO_PIPELINE_RULES.adminMaxUploadBytes + 1,
        audience: 'admin',
      }),
      { ok: false },
    )
  })
})
