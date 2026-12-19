import type {
  LlmCompletionInput,
  LlmCompletionResult,
  LlmProvider,
  LlmProviderInfo,
} from './types'

function isProduction(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.NODE_ENV ?? '').trim() === 'production'
}

/** Console is a local stub. Production without a real adapter key is not ready. */
export function consoleLlmReadyDetail(
  env: NodeJS.ProcessEnv = process.env,
): { ready: boolean; detail: string } {
  if (isProduction(env)) {
    return {
      ready: false,
      detail: 'Console LLM is for local development. Set a provider key in env.',
    }
  }
  return {
    ready: true,
    detail: 'Logs the prompt and returns a local draft. No network send.',
  }
}

function titleFromPrompt(prompt: string): string {
  const match = prompt.match(/^Title:\s*(.+)$/m)
  return (match?.[1] || '').trim()
}

/**
 * Local/dev adapter — never hits the network.
 * Default when no real adapter key is present outside production.
 */
export function createConsoleLlmProvider(
  env: NodeJS.ProcessEnv = process.env,
): LlmProvider {
  const readiness = consoleLlmReadyDetail(env)
  return {
    id: 'console',
    info(): LlmProviderInfo {
      return {
        id: 'console',
        label: 'Console (dev)',
        ready: readiness.ready,
        detail: readiness.detail,
      }
    },
    async complete(input: LlmCompletionInput): Promise<LlmCompletionResult> {
      if (!readiness.ready) {
        throw new Error(readiness.detail)
      }
      const prompt = (input.prompt || '').trim()
      if (!prompt) {
        throw new Error('Prompt is empty.')
      }
      const title = titleFromPrompt(prompt) || 'This event'
      console.info(
        '[llm:console]',
        JSON.stringify({
          systemPreview: (input.system || '').slice(0, 120),
          promptPreview: prompt.slice(0, 240),
          maxTokens: input.maxTokens ?? null,
        }),
      )
      return {
        text: `${title} is coming up. Check the listing for the time and place, then register if you plan to attend.`,
      }
    },
  }
}
