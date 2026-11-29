import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { normalizeAvailableCurrencies } from './types'

describe('normalizeAvailableCurrencies', () => {
  it('uppercases, dedupes, and keeps 3-letter ISO codes', () => {
    assert.deepEqual(normalizeAvailableCurrencies(['huf', 'EUR', 'eur', 'USD']), [
      'HUF',
      'EUR',
      'USD',
    ])
  })

  it('parses a comma-separated string', () => {
    assert.deepEqual(normalizeAvailableCurrencies('HUF, eur;usd'), ['HUF', 'EUR', 'USD'])
  })

  it('falls back to HUF when empty or invalid', () => {
    assert.deepEqual(normalizeAvailableCurrencies(null), ['HUF'])
    assert.deepEqual(normalizeAvailableCurrencies([]), ['HUF'])
    assert.deepEqual(normalizeAvailableCurrencies(['xx', 'EURO']), ['HUF'])
  })
})
