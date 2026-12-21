/**
 * Video pipeline caps for Media → Settings.
 * Pure: no db, no ffmpeg, no `server-only`.
 * Standing defaults: admin 100 MiB / 180 s; member 50 MiB / 60 s.
 */

export type VideoUploadAudience = 'admin' | 'member'

/** Typed video caps and decode rules — stored on the Media Settings document beside image rules. */
export type VideoPipelineRules = {
  /** Admin library byte ceiling. Over cap is refused. */
  adminMaxUploadBytes: number
  /** Admin library duration ceiling in seconds. */
  adminMaxDurationSec: number
  /** Member upload byte ceiling. Over cap is refused. */
  memberMaxUploadBytes: number
  /** Member upload duration ceiling in seconds. */
  memberMaxDurationSec: number
  /** Delivery max height in pixels. Scale down only. */
  maxHeight: number
  /** libx264 CRF. Lower is higher quality. */
  crf: number
  /**
   * Video bitrate cap in kbps. `0` keeps CRF-only encode.
   * A positive value adds ffmpeg `-maxrate` / `-bufsize`.
   */
  videoBitrateKbps: number
  /** AAC audio bitrate in kbps. */
  audioBitrateKbps: number
}

export const VIDEO_MIB = 1024 * 1024

export const DEFAULT_VIDEO_PIPELINE_RULES: VideoPipelineRules = {
  adminMaxUploadBytes: 100 * VIDEO_MIB,
  adminMaxDurationSec: 180,
  memberMaxUploadBytes: 50 * VIDEO_MIB,
  memberMaxDurationSec: 60,
  maxHeight: 1080,
  crf: 23,
  videoBitrateKbps: 0,
  audioBitrateKbps: 128,
}

/** Inclusive bounds for Media Settings form + normalize. */
export const VIDEO_UPLOAD_MIB_MIN = 1
export const VIDEO_UPLOAD_MIB_MAX = 1024
export const VIDEO_DURATION_SEC_MIN = 1
export const VIDEO_DURATION_SEC_MAX = 3600
export const VIDEO_MAX_HEIGHT_MIN = 240
export const VIDEO_MAX_HEIGHT_MAX = 2160
export const VIDEO_CRF_MIN = 16
export const VIDEO_CRF_MAX = 36
export const VIDEO_BITRATE_KBPS_MIN = 0
export const VIDEO_BITRATE_KBPS_MAX = 20000
export const VIDEO_AUDIO_BITRATE_KBPS_MIN = 64
export const VIDEO_AUDIO_BITRATE_KBPS_MAX = 320

export const VIDEO_UPLOAD_BYTES_MIN = VIDEO_UPLOAD_MIB_MIN * VIDEO_MIB
export const VIDEO_UPLOAD_BYTES_MAX = VIDEO_UPLOAD_MIB_MAX * VIDEO_MIB

function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

function clampUploadBytes(raw: unknown, fallback: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n)) return fallback
  const mib = Math.round(n / VIDEO_MIB)
  return clampInt(mib, VIDEO_UPLOAD_MIB_MIN, VIDEO_UPLOAD_MIB_MAX, fallback / VIDEO_MIB) * VIDEO_MIB
}

/** Merge/clamp partial video caps onto the standing defaults. */
export function normalizeVideoPipelineRules(raw: unknown): VideoPipelineRules {
  const base = DEFAULT_VIDEO_PIPELINE_RULES
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...base }
  }
  const row = raw as Record<string, unknown>
  return {
    adminMaxUploadBytes: clampUploadBytes(row.adminMaxUploadBytes, base.adminMaxUploadBytes),
    adminMaxDurationSec: clampInt(
      row.adminMaxDurationSec,
      VIDEO_DURATION_SEC_MIN,
      VIDEO_DURATION_SEC_MAX,
      base.adminMaxDurationSec,
    ),
    memberMaxUploadBytes: clampUploadBytes(row.memberMaxUploadBytes, base.memberMaxUploadBytes),
    memberMaxDurationSec: clampInt(
      row.memberMaxDurationSec,
      VIDEO_DURATION_SEC_MIN,
      VIDEO_DURATION_SEC_MAX,
      base.memberMaxDurationSec,
    ),
    maxHeight: clampInt(
      row.maxHeight,
      VIDEO_MAX_HEIGHT_MIN,
      VIDEO_MAX_HEIGHT_MAX,
      base.maxHeight,
    ),
    crf: clampInt(row.crf, VIDEO_CRF_MIN, VIDEO_CRF_MAX, base.crf),
    videoBitrateKbps: clampInt(
      row.videoBitrateKbps,
      VIDEO_BITRATE_KBPS_MIN,
      VIDEO_BITRATE_KBPS_MAX,
      base.videoBitrateKbps,
    ),
    audioBitrateKbps: clampInt(
      row.audioBitrateKbps,
      VIDEO_AUDIO_BITRATE_KBPS_MIN,
      VIDEO_AUDIO_BITRATE_KBPS_MAX,
      base.audioBitrateKbps,
    ),
  }
}

export function videoUploadByteCap(
  audience: VideoUploadAudience,
  rules: VideoPipelineRules = DEFAULT_VIDEO_PIPELINE_RULES,
): number {
  return audience === 'member' ? rules.memberMaxUploadBytes : rules.adminMaxUploadBytes
}

export function videoUploadDurationCap(
  audience: VideoUploadAudience,
  rules: VideoPipelineRules = DEFAULT_VIDEO_PIPELINE_RULES,
): number {
  return audience === 'member' ? rules.memberMaxDurationSec : rules.adminMaxDurationSec
}

/** Whole MiB for the Media Settings number fields. */
export function videoUploadBytesToMiB(bytes: number): number {
  return Math.round(bytes / VIDEO_MIB)
}

export function videoUploadMiBToBytes(mib: unknown, fallbackBytes: number): number {
  const n = typeof mib === 'number' ? mib : Number(mib)
  if (!Number.isFinite(n)) return fallbackBytes
  return clampUploadBytes(Math.round(n) * VIDEO_MIB, fallbackBytes)
}
