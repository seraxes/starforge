/**
 * Local MusicCatalogPort stub. No network. Production stays off.
 */

import { consoleMusicReady } from './resolve'
import {
  clampMusicSearchLimit,
  normalizeMusicSearchQuery,
  normalizeMusicTrackId,
} from './query'
import type {
  MusicCatalogProvider,
  MusicPreviewResult,
  MusicProviderInfo,
  MusicSearchInput,
  MusicSearchResult,
  MusicTrack,
  MusicTrackResult,
} from './types'

const CONSOLE_TRACKS: MusicTrack[] = [
  {
    provider: 'console',
    trackId: 'console-night-drive',
    title: 'Night Drive',
    artist: 'Starforge Console',
    durationSec: 32,
    previewOnly: true,
  },
  {
    provider: 'console',
    trackId: 'console-field-light',
    title: 'Field Light',
    artist: 'Starforge Console',
    durationSec: 28,
    previewOnly: true,
  },
  {
    provider: 'console',
    trackId: 'console-open-range',
    title: 'Open Range',
    artist: 'Starforge Console',
    durationSec: 40,
    previewOnly: true,
  },
]

export function createConsoleMusicProvider(
  env: NodeJS.ProcessEnv = process.env,
): MusicCatalogProvider {
  const ready = consoleMusicReady(env)
  return {
    id: 'console',
    info(): MusicProviderInfo {
      return {
        id: 'console',
        label: 'Console (dev)',
        ready,
        detail: ready
          ? 'Local catalog stub. No vendor network.'
          : 'Console music is for local development when no vendor key is set.',
      }
    },
    async search(input: MusicSearchInput): Promise<MusicSearchResult> {
      if (!ready) return { ok: false, error: 'Console music is not ready.' }
      const query = normalizeMusicSearchQuery(input.q)
      if (!query.ok) return query
      const limit = clampMusicSearchLimit(input.limit)
      const needle = query.q.toLowerCase()
      const tracks = CONSOLE_TRACKS.filter(
        (track) =>
          track.title.toLowerCase().includes(needle) ||
          track.artist.toLowerCase().includes(needle),
      ).slice(0, limit)
      return { ok: true, tracks }
    },
    async getTrack(trackId: string): Promise<MusicTrackResult> {
      if (!ready) return { ok: false, error: 'Console music is not ready.' }
      const id = normalizeMusicTrackId(trackId)
      if (!id.ok) return id
      const track = CONSOLE_TRACKS.find((row) => row.trackId === id.trackId)
      if (!track) return { ok: false, error: 'Unknown track.' }
      return { ok: true, track }
    },
    async preview(trackId: string): Promise<MusicPreviewResult> {
      const found = await this.getTrack(trackId)
      if (!found.ok) return found
      return {
        ok: true,
        preview: {
          provider: 'console',
          trackId: found.track.trackId,
          url: '',
          kind: 'none',
          expiresAt: null,
        },
      }
    },
  }
}
