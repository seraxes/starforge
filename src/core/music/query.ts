/**
 * Pure MusicCatalogPort input checks. Safe for unit tests — no network.
 */

import {
  MUSIC_SEARCH_LIMIT_DEFAULT,
  MUSIC_SEARCH_LIMIT_MAX,
  MUSIC_SEARCH_QUERY_MAX,
} from './types'

export function normalizeMusicSearchQuery(
  raw: unknown,
): { ok: true; q: string } | { ok: false; error: string } {
  const q = typeof raw === 'string' ? raw.trim() : ''
  if (!q) return { ok: false, error: 'Search query is empty.' }
  if (q.length > MUSIC_SEARCH_QUERY_MAX) {
    return { ok: false, error: 'Search query is too long.' }
  }
  return { ok: true, q }
}

export function clampMusicSearchLimit(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n)) return MUSIC_SEARCH_LIMIT_DEFAULT
  return Math.min(MUSIC_SEARCH_LIMIT_MAX, Math.max(1, Math.floor(n)))
}

export function normalizeMusicTrackId(
  raw: unknown,
): { ok: true; trackId: string } | { ok: false; error: string } {
  const trackId = typeof raw === 'string' ? raw.trim() : ''
  if (!trackId) return { ok: false, error: 'Track id is empty.' }
  if (trackId.length > 128) return { ok: false, error: 'Track id is too long.' }
  return { ok: true, trackId }
}

/** Epidemic asks for a stable anonymised id, never a name or email. */
export function musicPartnerUserId(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (!value) return 'anon'
  if (value.includes('@')) return 'anon'
  const cleaned = value.replace(/[^A-Za-z0-9._:-]/g, '').slice(0, 100)
  return cleaned || 'anon'
}
