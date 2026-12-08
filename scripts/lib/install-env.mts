/**
 * Shared env + npm-token loader for install update and modules apply.
 *
 * Reads /etc/starforge/starforge.env and the npm auth file the same way for
 * both paths. Forces STARFORGE_MODULE_SOURCE=registry and strips seeding flags.
 */

import { existsSync, readFileSync } from 'node:fs'

import { parseEnvFile } from './install-core.mts'

export function readNpmTokenFromFile(authFilePath: string): string {
  if (!existsSync(authFilePath)) return ''
  const raw = readFileSync(authFilePath, 'utf8').trim()
  if (!raw) return ''
  const match = raw.match(/^(?:NODE_AUTH_TOKEN|GITHUB_TOKEN)\s*=\s*(.+)$/m)
  if (match) return match[1].trim().replace(/^["']|["']$/g, '')
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    if (trimmed.includes('=')) continue
    return trimmed
  }
  return raw
}

export type LoadEnvForNpmResult =
  | { ok: true; env: NodeJS.ProcessEnv }
  | { ok: false; detail: string }

/**
 * Merge the Starforge env file into a base process env for npm / migrate / build.
 * Requires a non-empty token. Sets STARFORGE_MODULE_SOURCE=registry and deletes
 * STARFORGE_SEEDING / STARFORGE_ALLOW_PRODUCTION_SEED.
 */
export function loadEnvForNpm(opts: {
  envFilePath: string
  token: string
  /** Defaults to process.env. Tests pass a fixture without DATABASE_URL etc. */
  baseEnv?: NodeJS.ProcessEnv
}): LoadEnvForNpmResult {
  const token = opts.token.trim()
  if (!token) {
    return { ok: false, detail: 'npm auth token is empty' }
  }
  if (!existsSync(opts.envFilePath)) {
    return { ok: false, detail: `Env file missing: ${opts.envFilePath}` }
  }
  const parsed = parseEnvFile(readFileSync(opts.envFilePath, 'utf8'))
  const env: NodeJS.ProcessEnv = { ...(opts.baseEnv ?? process.env) }
  for (const [key, value] of Object.entries(parsed)) {
    env[key] = value
  }
  env.NODE_AUTH_TOKEN = token
  env.STARFORGE_MODULE_SOURCE = 'registry'
  delete env.STARFORGE_SEEDING
  delete env.STARFORGE_ALLOW_PRODUCTION_SEED
  return { ok: true, env }
}

/**
 * Load token from the auth file, then loadEnvForNpm. Empty or missing token fails.
 */
export function loadEnvForNpmFromFiles(opts: {
  envFilePath: string
  npmAuthFilePath: string
  baseEnv?: NodeJS.ProcessEnv
}): LoadEnvForNpmResult {
  const token = readNpmTokenFromFile(opts.npmAuthFilePath)
  if (!token) {
    return {
      ok: false,
      detail: `npm auth token missing or empty: ${opts.npmAuthFilePath}`,
    }
  }
  return loadEnvForNpm({
    envFilePath: opts.envFilePath,
    token,
    baseEnv: opts.baseEnv,
  })
}

/**
 * Load /etc/starforge/starforge.env for reset-admin (no npm token required).
 * Strips seeding flags. Does not require NODE_AUTH_TOKEN.
 */
export function loadStarforgeEnvFile(opts: {
  envFilePath: string
  baseEnv?: NodeJS.ProcessEnv
}): LoadEnvForNpmResult {
  if (!existsSync(opts.envFilePath)) {
    return { ok: false, detail: `Env file missing: ${opts.envFilePath}` }
  }
  const parsed = parseEnvFile(readFileSync(opts.envFilePath, 'utf8'))
  const env: NodeJS.ProcessEnv = { ...(opts.baseEnv ?? process.env) }
  for (const [key, value] of Object.entries(parsed)) {
    env[key] = value
  }
  delete env.STARFORGE_SEEDING
  delete env.STARFORGE_ALLOW_PRODUCTION_SEED
  return { ok: true, env }
}
