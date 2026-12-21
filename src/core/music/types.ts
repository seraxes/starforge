/**
 * MusicCatalogPort — licensed catalog search and preview.
 *
 * Product code calls search / getTrack / preview only. Secrets stay in env /
 * the Environment overlay. Social is the first consumer (story overlay).
 * Do not hard-code Soundstripe or Epidemic Sound in a pack.
 */

export type MusicProviderId = 'console' | 'soundstripe' | 'epidemic'

export type MusicPreviewKind = 'mp3' | 'hls' | 'none'

export type MusicTrack = {
  provider: MusicProviderId
  trackId: string
  title: string
  artist: string
  durationSec: number | null
  previewOnly: boolean
}

export type MusicSearchInput = {
  q: string
  limit?: number
  /** Stable internal user id for vendor attribution. Never an email. */
  userId?: string
}

export type MusicSearchResult =
  | { ok: true; tracks: MusicTrack[] }
  | { ok: false; error: string }

export type MusicTrackResult =
  | { ok: true; track: MusicTrack }
  | { ok: false; error: string }

export type MusicPreview = {
  provider: MusicProviderId
  trackId: string
  url: string
  kind: MusicPreviewKind
  expiresAt: string | null
}

export type MusicPreviewResult =
  | { ok: true; preview: MusicPreview }
  | { ok: false; error: string }

export type MusicProviderInfo = {
  id: MusicProviderId
  label: string
  ready: boolean
  detail?: string
}

export type MusicCatalogProvider = {
  id: MusicProviderId
  info(): MusicProviderInfo
  search(input: MusicSearchInput): Promise<MusicSearchResult>
  getTrack(trackId: string, userId?: string): Promise<MusicTrackResult>
  preview(trackId: string, userId?: string): Promise<MusicPreviewResult>
}

export type MusicFetch = (
  input: string,
  init?: RequestInit,
) => Promise<Response>

export const MUSIC_SEARCH_QUERY_MAX = 512
export const MUSIC_SEARCH_LIMIT_DEFAULT = 10
export const MUSIC_SEARCH_LIMIT_MAX = 20

export function isMusicProviderId(value: unknown): value is MusicProviderId {
  return value === 'console' || value === 'soundstripe' || value === 'epidemic'
}
