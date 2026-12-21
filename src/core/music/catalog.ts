/**
 * MusicCatalogPort factory. Safe for unit tests when fetch is injected.
 */

import { createConsoleMusicProvider } from './console'
import { createEpidemicMusicProvider } from './epidemic'
import { listReadyMusicProviderIds } from './resolve'
import { createSoundstripeMusicProvider } from './soundstripe'
import type {
  MusicCatalogProvider,
  MusicFetch,
  MusicProviderId,
} from './types'
import { isMusicProviderId } from './types'

export type MusicCatalogFactoryOptions = {
  env?: NodeJS.ProcessEnv
  fetchImpl?: MusicFetch
}

export function createMusicProvider(
  id: MusicProviderId,
  options: MusicCatalogFactoryOptions = {},
): MusicCatalogProvider | null {
  const env = options.env ?? process.env
  if (id === 'console') return createConsoleMusicProvider(env)
  if (id === 'soundstripe') {
    return createSoundstripeMusicProvider({ env, fetchImpl: options.fetchImpl })
  }
  if (id === 'epidemic') {
    return createEpidemicMusicProvider({ env, fetchImpl: options.fetchImpl })
  }
  return null
}

export function listMusicProviders(
  options: MusicCatalogFactoryOptions = {},
): MusicCatalogProvider[] {
  const env = options.env ?? process.env
  return listReadyMusicProviderIds(env)
    .map((id) => createMusicProvider(id, options))
    .filter((provider): provider is MusicCatalogProvider => {
      return Boolean(provider && provider.info().ready)
    })
}

export function getMusicProvider(
  id: unknown,
  options: MusicCatalogFactoryOptions = {},
): MusicCatalogProvider | null {
  if (!isMusicProviderId(id)) return null
  const provider = createMusicProvider(id, options)
  if (!provider || !provider.info().ready) return null
  return provider
}
