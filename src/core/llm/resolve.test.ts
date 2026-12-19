import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { createConsoleLlmProvider } from './console'
import { llmProviderReady, resolveLlmProviderId } from './resolve'

describe('LlmProvider resolve', () => {
  it('success: console is ready outside production', async () => {
    const env = { NODE_ENV: 'development' } as NodeJS.ProcessEnv
    assert.equal(resolveLlmProviderId(env), 'console')
    assert.equal(llmProviderReady(env), true)
    const provider = createConsoleLlmProvider(env)
    assert.equal(provider.info().ready, true)
    const result = await provider.complete({
      system: 'Write a short event description.',
      prompt: 'Title: Night game\nVenue: North field',
      maxTokens: 200,
    })
    assert.match(result.text, /Night game/)
  })

  it('failure: production without a key is not ready', () => {
    const env = { NODE_ENV: 'production' } as NodeJS.ProcessEnv
    assert.equal(resolveLlmProviderId(env), '')
    assert.equal(llmProviderReady(env), false)
    assert.equal(createConsoleLlmProvider(env).info().ready, false)
  })
})
