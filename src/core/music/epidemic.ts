/**
 * Epidemic Sound MusicCatalogPort adapter.
 * Bearer key stays on the server. Preview uses HLS `/stream`, never `/download`.
 */

import { asArray, asFiniteNumber, asRecord, asString, musicHttpJson } from './http'
import {
  clampMusicSearchLimit,
  musicPartnerUserId,
  normalizeMusicSearchQuery,
  normalizeMusicTrackId,
} from './query'
import { epidemicSoundApiKey, epidemicSoundReady } from './resolve'
import type {
  MusicCatalogProvider,
  MusicFetch,
  MusicPreviewResult,
  MusicProviderInfo,
  MusicSearchInput,
  MusicSearchResult,
  MusicTrack,
  MusicTrackResult,
} from './types'

const EPIDEMIC_API = 'https://api.epidemicsound.com/v0'

type EpidemicOptions = {
  env?: NodeJS.ProcessEnv
  fetchImpl?: MusicFetch
}

function headers(apiKey: string, userId?: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    Accept: 'application/json',
    'x-partner-user-id': musicPartnerUserId(userId),
  }
}

function artistFromTrack(track: Record<string, unknown>): string {
  const main = asArray(track.mainArtists)
    .map((row) => asString(row))
    .filter(Boolean)
  return main[0] ?? ''
}

function mapTrack(row: unknown): MusicTrack | null {
  const track = asRecord(row)
  if (!track) return null
  const trackId = asString(track.id)
  const title = asString(track.title)
  if (!trackId || !title) return null
  return {
    provider: 'epidemic',
    trackId,
    title,
    artist: artistFromTrack(track),
    durationSec: asFiniteNumber(track.length),
    previewOnly: track.isPreviewOnly === true,
  }
}

export function createEpidemicMusicProvider(
  options: EpidemicOptions = {},
): MusicCatalogProvider {
  const env = options.env ?? process.env
  const fetchImpl = options.fetchImpl ?? fetch
  const apiKey = epidemicSoundApiKey(env)
  const ready = epidemicSoundReady(env)

  return {
    id: 'epidemic',
    info(): MusicProviderInfo {
      return {
        id: 'epidemic',
        label: 'Epidemic Sound',
        ready,
        detail: ready ? undefined : 'EPIDEMIC_SOUND_API_KEY is unset.',
      }
    },
    async search(input: MusicSearchInput): Promise<MusicSearchResult> {
      if (!ready) return { ok: false, error: 'Epidemic Sound is not ready.' }
      const query = normalizeMusicSearchQuery(input.q)
      if (!query.ok) return query
      const limit = clampMusicSearchLimit(input.limit)
      const params = new URLSearchParams()
      params.set('term', query.q)
      params.set('limit', String(limit))
      const result = await musicHttpJson(
        fetchImpl,
        `${EPIDEMIC_API}/tracks/search?${params.toString()}`,
        headers(apiKey, input.userId),
      )
      if (!result.ok) return result
      const body = asRecord(result.body)
      if (!body) return { ok: false, error: 'Vendor returned invalid JSON.' }
      const tracks: MusicTrack[] = []
      for (const row of asArray(body.tracks)) {
        const track = mapTrack(row)
        if (track) tracks.push(track)
      }
      return { ok: true, tracks }
    },
    async getTrack(trackId: string, userId?: string): Promise<MusicTrackResult> {
      if (!ready) return { ok: false, error: 'Epidemic Sound is not ready.' }
      const id = normalizeMusicTrackId(trackId)
      if (!id.ok) return id
      const params = new URLSearchParams()
      params.set('trackId', id.trackId)
      const result = await musicHttpJson(
        fetchImpl,
        `${EPIDEMIC_API}/tracks/metadata?${params.toString()}`,
        headers(apiKey, userId),
      )
      if (!result.ok) return result
      const body = result.body
      const rows = Array.isArray(body)
        ? body
        : asArray(asRecord(body)?.tracks)
      const track = mapTrack(rows[0])
      if (!track) return { ok: false, error: 'Unknown track.' }
      return { ok: true, track }
    },
    async preview(trackId: string, userId?: string): Promise<MusicPreviewResult> {
      if (!ready) return { ok: false, error: 'Epidemic Sound is not ready.' }
      const id = normalizeMusicTrackId(trackId)
      if (!id.ok) return id
      const result = await musicHttpJson(
        fetchImpl,
        `${EPIDEMIC_API}/tracks/${encodeURIComponent(id.trackId)}/stream`,
        headers(apiKey, userId),
      )
      if (!result.ok) return result
      const body = asRecord(result.body)
      const url = body ? asString(body.url) : ''
      if (!url) return { ok: false, error: 'Preview URL is missing.' }
      return {
        ok: true,
        preview: {
          provider: 'epidemic',
          trackId: id.trackId,
          url,
          kind: 'hls',
          expiresAt: body ? asString(body.expires) || null : null,
        },
      }
    },
  }
}
