/**
 * Pure LlmProvider pick. Safe for unit tests — no server-only, no network.
 * First real adapter ships only when its key already exists in env.
 */

import { isLlmProviderId, type LlmProviderId } from './types'

function trim(key: string, env: NodeJS.ProcessEnv): string {
  return (env[key] ?? '').trim()
}

function isProduction(env: NodeJS.ProcessEnv): boolean {
  return (env.NODE_ENV ?? '').trim() === 'production'
}

/**
 * Active adapter id.
 * Unset: console outside production; empty in production until a real key exists.
 */
export function resolveLlmProviderId(
  env: NodeJS.ProcessEnv = process.env,
): LlmProviderId | '' {
  const requested = trim('STARFORGE_LLM_PROVIDER', env)
  if (isLlmProviderId(requested)) return requested
  if (!isProduction(env)) return 'console'
  return ''
}

/** True when the active adapter can complete a prompt. Missing key → false. */
export function llmProviderReady(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const id = resolveLlmProviderId(env)
  if (id === 'console') return !isProduction(env)
  return false
}
