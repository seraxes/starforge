import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const storePath = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../packages/module-chat/src/store.ts',
)

describe('product:chat social facts', () => {
  it('loads block and follow through the Social server door', () => {
    const source = readFileSync(storePath, 'utf8')
    assert.match(source, /@\/modules\/social\/api\.server/)
    assert.match(source, /areBlocked/)
    assert.match(source, /findFollow/)
    assert.equal(source.includes('friends-store'), false)
    assert.equal(source.includes('follows-store'), false)
    assert.equal(source.includes('sfSocial'), false)
    assert.equal(source.includes('sf_social_'), false)
  })
})
