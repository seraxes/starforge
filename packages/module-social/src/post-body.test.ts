import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

import { sanitizedSocialPostBody } from './post-body'

describe('sanitizedSocialPostBody', () => {
  it('keeps sanitized editorial HTML (success path)', () => {
    const body = sanitizedSocialPostBody('<p>Hello <strong>feed</strong></p>')
    assert.match(body, /Hello/)
    assert.match(body, /<strong>/)
    assert.equal(body.includes('<script'), false)

    const helper = readFileSync(new URL('./post-body.ts', import.meta.url), 'utf8')
    assert.match(helper, /sanitizeRichHtml\(raw\)\.trim\(\)/)
    assert.doesNotMatch(helper, /\|\|/)
  })

  it('returns empty when sanitize strips the body, and does not keep raw HTML (failure path)', () => {
    assert.equal(sanitizedSocialPostBody('<script>alert(1)</script>'), '')
    assert.equal(sanitizedSocialPostBody('   '), '')
    assert.notEqual(
      sanitizedSocialPostBody('<script>alert(1)</script>'),
      '<script>alert(1)</script>',
    )

    const actions = readFileSync(new URL('./actions.ts', import.meta.url), 'utf8')
    assert.doesNotMatch(actions, /sanitizeRichHtml\([^)]*\)\.trim\(\)\s*\|\|/)
    assert.match(actions, /sanitizedSocialPostBody/)
  })
})
