/**
 * LlmProvider factory — Core port. Secrets stay in env / the Environment overlay.
 */

import 'server-only'

import { createConsoleLlmProvider } from './console'
import { llmProviderReady, resolveLlmProviderId } from './resolve'
import type { LlmProvider } from './types'

export type {
  LlmCompletionInput,
  LlmCompletionResult,
  LlmProvider,
  LlmProviderId,
  LlmProviderInfo,
} from './types'
export { LLM_PROVIDERS, isLlmProviderId } from './types'
export { llmProviderReady, resolveLlmProviderId } from './resolve'
export { createConsoleLlmProvider } from './console'

export function createLlmProvider(
  env: NodeJS.ProcessEnv = process.env,
): LlmProvider | null {
  const id = resolveLlmProviderId(env)
  if (id === 'console') return createConsoleLlmProvider(env)
  return null
}

/** Active provider, or null when the adapter is missing or not ready. */
export function getLlmProvider(
  env: NodeJS.ProcessEnv = process.env,
): LlmProvider | null {
  if (!llmProviderReady(env)) return null
  const provider = createLlmProvider(env)
  if (!provider || !provider.info().ready) return null
  return provider
}
