import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

import { sanitizeRichHtml } from '../../../src/modules/rich-editor/sanitize'

describe('sanitizedSocialPostBody', () => {
  it('keeps sanitized editorial HTML (success path)', () => {
    const body = sanitizeRichHtml('<p>Hello <strong>feed</strong></p>').trim()
    assert.match(body, /Hello/)
    assert.match(body, /<strong>/)

    const helper = readFileSync(new URL('./post-body.ts', import.meta.url), 'utf8')
    assert.match(helper, /sanitizeRichHtml\(raw\)\.trim\(\)/)
    assert.doesNotMatch(helper, /\|\|/)
  })

  it('returns empty when sanitize strips the body, and does not keep raw HTML (failure path)', () => {
    assert.equal(sanitizeRichHtml('<script>alert(1)</script>').trim(), '')
    assert.equal(sanitizeRichHtml('   ').trim(), '')

    const actions = readFileSync(new URL('./actions.ts', import.meta.url), 'utf8')
    assert.doesNotMatch(actions, /sanitizeRichHtml\([^)]*\)\.trim\(\)\s*\|\|/)
    assert.match(actions, /sanitizedSocialPostBody/)
  })
})
