/**
 * Lottie JSON check for admin library uploads.
 * A sticker file is a LottieFiles (or compatible) animation document:
 * a version string and a layers array. Client-safe. No player.
 */

/** Refuse oversized animation documents. */
export const LOTTIE_JSON_MAX_BYTES = 1_500_000

export const LOTTIE_JSON_MIME = 'application/json'

/** True when the bytes are a Lottie animation document within the size cap. */
export function isLottieJson(raw: Buffer | string): boolean {
  const text = typeof raw === 'string' ? raw : raw.toString('utf8')
  if (!text.trim()) return false
  if (Buffer.byteLength(text) > LOTTIE_JSON_MAX_BYTES) return false
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return false
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false
  const row = parsed as Record<string, unknown>
  if (typeof row.v !== 'string' || !row.v.trim() || row.v.length > 32) return false
  if (!Array.isArray(row.layers) || row.layers.length > 200) return false
  return true
}
