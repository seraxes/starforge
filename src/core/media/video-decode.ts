/**
 * Video decode flags and ffprobe parsing for Media.
 * Rules own the flags. Pure: no db, no spawn, no `server-only`.
 * Delivery is one H.264 + AAC MP4, scale down only, max height 1080.
 */

export const VIDEO_DELIVERY_MIME = 'video/mp4'
export const VIDEO_DELIVERY_EXT = '.mp4'
export const VIDEO_POSTER_MIME = 'image/webp'
export const VIDEO_MAX_HEIGHT = 1080
export const VIDEO_FFMPEG_MISSING =
  'Video upload needs ffmpeg and ffprobe on PATH, or FFMPEG_PATH.'

export type FfprobeVideo = {
  durationSec: number
  durationMs: number
  width: number | null
  height: number | null
}

type ProbeStream = {
  codec_type?: unknown
  width?: unknown
  height?: unknown
  duration?: unknown
}

type ProbeDoc = {
  format?: { duration?: unknown }
  streams?: ProbeStream[]
}

function asPositiveNumber(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n) || n <= 0) return null
  return n
}

function asPositiveInt(raw: unknown): number | null {
  const n = asPositiveNumber(raw)
  if (n == null) return null
  return Math.round(n)
}

/** Parse ffprobe JSON into duration and the first video stream size. */
export function parseFfprobeVideo(raw: unknown): FfprobeVideo | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const doc = raw as ProbeDoc
  const streams = Array.isArray(doc.streams) ? doc.streams : []
  const video = streams.find((stream) => stream.codec_type === 'video')
  if (!video) return null
  const durationSec =
    asPositiveNumber(doc.format?.duration) ?? asPositiveNumber(video.duration)
  if (durationSec == null) return null
  return {
    durationSec,
    durationMs: Math.max(1, Math.round(durationSec * 1000)),
    width: asPositiveInt(video.width),
    height: asPositiveInt(video.height),
  }
}

export function ffprobeJsonArgs(inputPath: string): string[] {
  return [
    '-v',
    'error',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    inputPath,
  ]
}

/** Scale down only. Keep even dimensions for H.264 yuv420p. */
export function videoScaleFilter(maxHeight: number = VIDEO_MAX_HEIGHT): string {
  const cap = Number.isFinite(maxHeight) && maxHeight > 0 ? Math.round(maxHeight) : VIDEO_MAX_HEIGHT
  return `scale=-2:'min(${cap},ih)'`
}

/** ffmpeg args: H.264 + AAC MP4, optional audio, faststart. */
export function ffmpegDeliveryArgs(inputPath: string, outputPath: string): string[] {
  return [
    '-y',
    '-i',
    inputPath,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-vf',
    videoScaleFilter(),
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '23',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    outputPath,
  ]
}

/** First frame of the delivery file, written as PNG for the poster WebP. */
export function ffmpegPosterArgs(inputPath: string, outputPath: string): string[] {
  return ['-y', '-i', inputPath, '-frames:v', '1', '-f', 'image2', outputPath]
}