/**
 * Pure MusicCatalogPort pick. Safe for unit tests — no server-only, no network.
 * A vendor adapter is ready only when its key is already in env.
 */

import type { MusicProviderId } from './types'

function trim(key: string, env: NodeJS.ProcessEnv): string {
  return (env[key] ?? '').trim()
}

function isProduction(env: NodeJS.ProcessEnv): boolean {
  return (env.NODE_ENV ?? '').trim() === 'production'
}

export function soundstripeApiKey(
  env: NodeJS.ProcessEnv = process.env,
): string {
  return trim('SOUNDSTRIPE_API_KEY', env)
}

export function epidemicSoundApiKey(
  env: NodeJS.ProcessEnv = process.env,
): string {
  return trim('EPIDEMIC_SOUND_API_KEY', env)
}

export function soundstripeReady(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return soundstripeApiKey(env).length > 0
}

export function epidemicSoundReady(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return epidemicSoundApiKey(env).length > 0
}

/** Console stub: local only, and only when neither vendor key is set. */
export function consoleMusicReady(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (isProduction(env)) return false
  return !soundstripeReady(env) && !epidemicSoundReady(env)
}

export function listReadyMusicProviderIds(
  env: NodeJS.ProcessEnv = process.env,
): MusicProviderId[] {
  const ids: MusicProviderId[] = []
  if (consoleMusicReady(env)) ids.push('console')
  if (soundstripeReady(env)) ids.push('soundstripe')
  if (epidemicSoundReady(env)) ids.push('epidemic')
  return ids
}

export function musicCatalogReady(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return listReadyMusicProviderIds(env).length > 0
}
