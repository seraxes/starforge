/**
 * Soundstripe MusicCatalogPort adapter.
 * Token auth stays on the server. Preview uses the signed MP3 URL; WAV stays off.
 */

import { asArray, asFiniteNumber, asRecord, asString, musicHttpJson } from './http'
import {
  clampMusicSearchLimit,
  normalizeMusicSearchQuery,
  normalizeMusicTrackId,
} from './query'
import { soundstripeApiKey, soundstripeReady } from './resolve'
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

const SOUNDSTRIPE_API = 'https://api.soundstripe.com/v1'

type SoundstripeOptions = {
  env?: NodeJS.ProcessEnv
  fetchImpl?: MusicFetch
}

function headers(apiKey: string): Record<string, string> {
  return {
    Authorization: `Token ${apiKey}`,
    Accept: 'application/vnd.api+json',
  }
}

function includedIndex(body: Record<string, unknown>): Map<string, Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>()
  for (const row of asArray(body.included)) {
    const rec = asRecord(row)
    if (!rec) continue
    const type = asString(rec.type)
    const id = asString(rec.id)
    if (!type || !id) continue
    map.set(`${type}:${id}`, rec)
  }
  return map
}

function relationshipId(
  song: Record<string, unknown>,
  name: string,
): string {
  const relationships = asRecord(song.relationships)
  const rel = relationships ? asRecord(relationships[name]) : null
  const first = rel ? asRecord(asArray(rel.data)[0]) : null
  return first ? asString(first.id) : ''
}

function mapSong(
  song: Record<string, unknown>,
  included: Map<string, Record<string, unknown>>,
): MusicTrack | null {
  const trackId = asString(song.id)
  const attributes = asRecord(song.attributes)
  if (!trackId || !attributes) return null
  const title = asString(attributes.title)
  if (!title) return null
  const artistId = relationshipId(song, 'artists')
  const artistRec = artistId ? included.get(`artists:${artistId}`) : null
  const artistAttrs = artistRec ? asRecord(artistRec.attributes) : null
  const audioId = relationshipId(song, 'audio_files')
  const audioRec = audioId ? included.get(`audio_files:${audioId}`) : null
  const audioAttrs = audioRec ? asRecord(audioRec.attributes) : null
  const duration = audioAttrs ? asFiniteNumber(audioAttrs.duration) : null
  return {
    provider: 'soundstripe',
    trackId,
    title,
    artist: artistAttrs ? asString(artistAttrs.name) : '',
    durationSec: duration,
    previewOnly: false,
  }
}

function previewFromSong(
  song: Record<string, unknown>,
  included: Map<string, Record<string, unknown>>,
): { url: string } | null {
  const audioId = relationshipId(song, 'audio_files')
  const audioRec = audioId ? included.get(`audio_files:${audioId}`) : null
  const audioAttrs = audioRec ? asRecord(audioRec.attributes) : null
  const versions = audioAttrs ? asRecord(audioAttrs.versions) : null
  const mp3 = versions ? asString(versions.mp3) : ''
  if (!mp3) return null
  return { url: mp3 }
}

export function createSoundstripeMusicProvider(
  options: SoundstripeOptions = {},
): MusicCatalogProvider {
  const env = options.env ?? process.env
  const fetchImpl = options.fetchImpl ?? fetch
  const apiKey = soundstripeApiKey(env)
  const ready = soundstripeReady(env)

  async function loadSong(trackId: string): Promise<
    | { ok: true; song: Record<string, unknown>; included: Map<string, Record<string, unknown>> }
    | { ok: false; error: string }
  > {
    const url = `${SOUNDSTRIPE_API}/songs/${encodeURIComponent(trackId)}`
    const result = await musicHttpJson(fetchImpl, url, headers(apiKey))
    if (!result.ok) return result
    const body = asRecord(result.body)
    const song = body ? asRecord(body.data) : null
    if (!body || !song) return { ok: false, error: 'Unknown track.' }
    return { ok: true, song, included: includedIndex(body) }
  }

  return {
    id: 'soundstripe',
    info(): MusicProviderInfo {
      return {
        id: 'soundstripe',
        label: 'Soundstripe',
        ready,
        detail: ready ? undefined : 'SOUNDSTRIPE_API_KEY is unset.',
      }
    },
    async search(input: MusicSearchInput): Promise<MusicSearchResult> {
      if (!ready) return { ok: false, error: 'Soundstripe is not ready.' }
      const query = normalizeMusicSearchQuery(input.q)
      if (!query.ok) return query
      const limit = clampMusicSearchLimit(input.limit)
      const params = new URLSearchParams()
      params.set('filter[q]', query.q)
      params.set('page[size]', String(limit))
      const result = await musicHttpJson(
        fetchImpl,
        `${SOUNDSTRIPE_API}/songs?${params.toString()}`,
        headers(apiKey),
      )
      if (!result.ok) return result
      const body = asRecord(result.body)
      if (!body) return { ok: false, error: 'Vendor returned invalid JSON.' }
      const included = includedIndex(body)
      const tracks: MusicTrack[] = []
      for (const row of asArray(body.data)) {
        const song = asRecord(row)
        if (!song) continue
        const track = mapSong(song, included)
        if (track) tracks.push(track)
      }
      return { ok: true, tracks }
    },
    async getTrack(trackId: string): Promise<MusicTrackResult> {
      if (!ready) return { ok: false, error: 'Soundstripe is not ready.' }
      const id = normalizeMusicTrackId(trackId)
      if (!id.ok) return id
      const loaded = await loadSong(id.trackId)
      if (!loaded.ok) return loaded
      const track = mapSong(loaded.song, loaded.included)
      if (!track) return { ok: false, error: 'Unknown track.' }
      return { ok: true, track }
    },
    async preview(trackId: string): Promise<MusicPreviewResult> {
      if (!ready) return { ok: false, error: 'Soundstripe is not ready.' }
      const id = normalizeMusicTrackId(trackId)
      if (!id.ok) return id
      const loaded = await loadSong(id.trackId)
      if (!loaded.ok) return loaded
      const preview = previewFromSong(loaded.song, loaded.included)
      if (!preview) return { ok: false, error: 'Preview URL is missing.' }
      return {
        ok: true,
        preview: {
          provider: 'soundstripe',
          trackId: id.trackId,
          url: preview.url,
          kind: 'mp3',
          expiresAt: null,
        },
      }
    },
  }
}
