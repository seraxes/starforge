import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { loadOptionalPackModule } from './load-optional-pack-export'

describe('loadOptionalPackModule', () => {
  it('returns the module when the pack export exists', async () => {
    const mod = await loadOptionalPackModule<{ EMPTY_TIER_PRICE_RULES?: unknown }>(
      '@seraxes/module-events/price-rules',
    )
    assert.ok(mod)
    assert.ok(mod!.EMPTY_TIER_PRICE_RULES)
  })

  it('returns null when the pinned pack does not export that path', async () => {
    const missing = await loadOptionalPackModule(
      '@seraxes/module-events/public/DoesNotExistPage',
    )
    assert.equal(missing, null)
    assert.equal(await loadOptionalPackModule('   '), null)
  })
})
