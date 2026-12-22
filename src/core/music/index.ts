/**
 * MusicCatalogPort factory — Core port. Secrets stay in env / the Environment overlay.
 */

import 'server-only'

import {
  getMusicProvider,
  listMusicProviders,
} from './catalog'
import { musicCatalogReady } from './resolve'
import type {
  MusicCatalogProvider,
  MusicPreview,
  MusicPreviewKind,
  MusicPreviewResult,
  MusicProviderId,
  MusicProviderInfo,
  MusicSearchInput,
  MusicSearchResult,
  MusicTrack,
  MusicTrackResult,
} from './types'

export type {
  MusicCatalogProvider,
  MusicPreview,
  MusicPreviewKind,
  MusicPreviewResult,
  MusicProviderId,
  MusicProviderInfo,
  MusicSearchInput,
  MusicSearchResult,
  MusicTrack,
  MusicTrackResult,
}
export { isMusicProviderId } from './types'
export {
  consoleMusicReady,
  epidemicSoundReady,
  listReadyMusicProviderIds,
  musicCatalogReady,
  soundstripeReady,
} from './resolve'
export { getMusicProvider, listMusicProviders } from './catalog'

export function getMusicCatalog(
  env: NodeJS.ProcessEnv = process.env,
): MusicCatalogProvider[] {
  if (!musicCatalogReady(env)) return []
  return listMusicProviders({ env })
}

export function getReadyMusicProvider(
  id: string,
  env: NodeJS.ProcessEnv = process.env,
): MusicCatalogProvider | null {
  return getMusicProvider(id, { env })
}
