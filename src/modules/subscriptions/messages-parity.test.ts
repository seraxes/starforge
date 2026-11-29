import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const dir = dirname(fileURLToPath(import.meta.url))

function loadKeys(file: string): string[] {
  const raw = JSON.parse(readFileSync(join(dir, 'messages', file), 'utf8')) as Record<
    string,
    unknown
  >
  return Object.keys(raw).sort()
}

describe('product:subscriptions message packs', () => {
  it('keeps the same keys in en.json and hu.json', () => {
    const en = loadKeys('en.json')
    const hu = loadKeys('hu.json')
    assert.deepEqual(hu, en)
  })
})