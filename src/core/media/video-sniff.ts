/**
 * Video magic-byte sniff for Media.
 * Accepts MP4, WebM, and QuickTime. A client MIME that does not match the
 * bytes is refused. Pure: no db, no ffmpeg, no `server-only`.
 */

import {
  DEFAULT_VIDEO_PIPELINE_RULES,
  videoUploadByteCap,
  videoUploadDurationCap,
  type VideoPipelineRules,
  type VideoUploadAudience,
} from './video-pipeline'

export const VIDEO_MIMES = ['video/mp4', 'video/webm', 'video/quicktime'] as const

export type VideoMime = (typeof VIDEO_MIMES)[number]

const MP4_BRANDS = new Set([
  'isom',
  'iso2',
  'iso3',
  'iso4',
  'iso5',
  'iso6',
  'iso7',
  'iso8',
  'iso9',
  'mp41',
  'mp42',
  'avc1',
  'avc3',
  'dash',
  'mmp4',
  'M4V ',
  'M4VH',
  'M4VP',
  'MSNV',
])

const QUICKTIME_BRANDS = new Set(['qt  '])

const IMAGE_FTYP_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'mif1',
  'msf1',
  'avif',
  'avis',
])

const NAME_EXTS: Record<VideoMime, readonly string[]> = {
  'video/mp4': ['.mp4', '.m4v'],
  'video/webm': ['.webm'],
  'video/quicktime': ['.mov', '.qt'],
}

const MIME_ALIASES: Record<string, VideoMime> = {
  'video/mp4': 'video/mp4',
  'video/x-m4v': 'video/mp4',
  'video/webm': 'video/webm',
  'video/quicktime': 'video/quicktime',
  'video/mov': 'video/quicktime',
}

const EBML_MAGIC = [0x1a, 0x45, 0xdf, 0xa3]

function fileExt(fileName: string): string {
  const name = (fileName || '').toLowerCase()
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot) : ''
}

function startsWith(bytes: Uint8Array, magic: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + magic.length) return false
  return magic.every((value, index) => bytes[offset + index] === value)
}

function fourCC(bytes: Uint8Array, offset: number): string | null {
  if (bytes.length < offset + 4) return null
  return String.fromCharCode(
    bytes[offset]!,
    bytes[offset + 1]!,
    bytes[offset + 2]!,
    bytes[offset + 3]!,
  )
}

function readFtyp(bytes: Uint8Array): { major: string; brands: string[] } | null {
  if (bytes.length < 16) return null
  if (fourCC(bytes, 4) !== 'ftyp') return null
  const size =
    ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0
  const major = fourCC(bytes, 8)
  if (!major) return null
  const brands = [major]
  const boxEnd =
    size >= 16 && size <= bytes.length ? size : Math.min(bytes.length, 128)
  for (let offset = 16; offset + 4 <= boxEnd; offset += 4) {
    const brand = fourCC(bytes, offset)
    if (brand) brands.push(brand)
  }
  return { major, brands }
}

function readEbmlVint(
  bytes: Uint8Array,
  offset: number,
): { value: number; length: number } | null {
  if (offset >= bytes.length) return null
  const first = bytes[offset]!
  let mask = 0x80
  let length = 1
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1
    length += 1
  }
  if (length > 8 || offset + length > bytes.length) return null
  let value = first & (mask - 1)
  for (let i = 1; i < length; i += 1) {
    value = (value << 8) | bytes[offset + i]!
  }
  return { value, length }
}

function webmDocType(bytes: Uint8Array): string | null {
  if (!startsWith(bytes, EBML_MAGIC)) return null
  const sample = bytes.subarray(0, Math.min(bytes.length, 256))
  for (let i = 0; i + 3 < sample.length; i += 1) {
    if (sample[i] !== 0x42 || sample[i + 1] !== 0x82) continue
    const size = readEbmlVint(sample, i + 2)
    if (!size || size.value <= 0 || size.value > 16) continue
    const start = i + 2 + size.length
    if (start + size.value > sample.length) continue
    return new TextDecoder('utf-8', { fatal: false }).decode(
      sample.subarray(start, start + size.value),
    )
  }
  return null
}

function isoBmffVideoKind(bytes: Uint8Array): 'mp4' | 'quicktime' | null {
  const ftyp = readFtyp(bytes)
  if (!ftyp) return null
  if (IMAGE_FTYP_BRANDS.has(ftyp.major)) return null
  if (QUICKTIME_BRANDS.has(ftyp.major)) return 'quicktime'
  if (MP4_BRANDS.has(ftyp.major)) return 'mp4'
  if (ftyp.brands.some((brand) => QUICKTIME_BRANDS.has(brand))) return 'quicktime'
  if (ftyp.brands.some((brand) => MP4_BRANDS.has(brand))) return 'mp4'
  return null
}

/** Sniff MP4, WebM, or QuickTime from magic bytes. Other types return null. */
export function sniffVideoMime(bytes: Uint8Array): VideoMime | null {
  const iso = isoBmffVideoKind(bytes)
  if (iso === 'quicktime') return 'video/quicktime'
  if (iso === 'mp4') return 'video/mp4'
  if (webmDocType(bytes) === 'webm') return 'video/webm'
  return null
}

export function isVideoMime(mime: string): mime is VideoMime {
  return (VIDEO_MIMES as readonly string[]).includes((mime || '').trim().toLowerCase())
}

function canonicalClientMime(clientMime: string): VideoMime | null | 'generic' {
  const mime = clientMime.trim().toLowerCase()
  if (!mime || mime === 'application/octet-stream') return 'generic'
  return MIME_ALIASES[mime] ?? null
}

function mimeCompatible(declared: VideoMime, sniffed: VideoMime): boolean {
  if (declared === sniffed) return true
  const iso = sniffed === 'video/mp4' || sniffed === 'video/quicktime'
  const declaredIso = declared === 'video/mp4' || declared === 'video/quicktime'
  return iso && declaredIso
}

function nameAgrees(fileName: string, mime: VideoMime): boolean {
  const ext = fileExt(fileName)
  if (!ext) return true
  return NAME_EXTS[mime].includes(ext)
}

/**
 * Decide whether a video upload may proceed to later decode.
 * A refused file must not write. Duration is checked only when the caller
 * already knows it; this slice does not spawn ffprobe.
 */
export function decideVideoUpload(input: {
  mime: string
  name: string
  bytes: Uint8Array
  size?: number
  audience?: VideoUploadAudience
  rules?: VideoPipelineRules
  durationSec?: number
}): { ok: true; mime: VideoMime } | { ok: false } {
  const name = (input.name || '').trim()
  const mime = (input.mime || '').trim().toLowerCase()
  const size = input.size ?? input.bytes.length
  const audience = input.audience === 'member' ? 'member' : 'admin'
  const rules = input.rules ?? DEFAULT_VIDEO_PIPELINE_RULES
  const byteCap = videoUploadByteCap(audience, rules)

  if (!name || size <= 0 || input.bytes.length <= 0) return { ok: false }
  if (size > byteCap || input.bytes.length > byteCap) return { ok: false }

  if (typeof input.durationSec === 'number') {
    if (!Number.isFinite(input.durationSec) || input.durationSec <= 0) return { ok: false }
    if (input.durationSec > videoUploadDurationCap(audience, rules)) return { ok: false }
  }

  const sniffed = sniffVideoMime(input.bytes)
  if (!sniffed) return { ok: false }

  const declared = canonicalClientMime(mime)
  if (declared === null) return { ok: false }
  const accepted = declared === 'generic' ? sniffed : declared
  if (declared !== 'generic' && !mimeCompatible(declared, sniffed)) return { ok: false }
  if (!nameAgrees(name, accepted)) return { ok: false }
  return { ok: true, mime: accepted }
}
