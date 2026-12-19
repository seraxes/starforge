/**
 * LlmProvider infrastructure port.
 *
 * Product code calls `complete` only. Secrets stay in env / the Environment overlay.
 * Events is the first consumer (Draft description). Do not hard-code a vendor in a pack.
 */

export type LlmCompletionInput = {
  system?: string
  prompt: string
  maxTokens?: number
}

export type LlmCompletionResult = {
  text: string
}

export type LlmProviderInfo = {
  id: string
  label: string
  ready: boolean
  detail?: string
}

export type LlmProvider = {
  id: string
  complete(input: LlmCompletionInput): Promise<LlmCompletionResult>
  info(): LlmProviderInfo
}

export type LlmProviderId = 'console'

export const LLM_PROVIDERS: Array<{ value: LlmProviderId; label: string }> = [
  { value: 'console', label: 'Console (dev)' },
]

export function isLlmProviderId(value: unknown): value is LlmProviderId {
  return value === 'console'
}
