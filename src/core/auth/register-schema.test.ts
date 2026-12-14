import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { registerSchema } from './schemas'

const base = {
  name: 'Ada',
  email: 'Ada@Example.com',
  password: 'correct-horse',
  confirmPassword: 'correct-horse',
}

describe('register schema', () => {
  it('pass: matching passwords parse, and acceptTerms passes when terms are required', () => {
    const open = registerSchema().safeParse(base)
    assert.equal(open.success, true)
    assert.equal(open.data?.email, 'ada@example.com')

    const withTerms = registerSchema({ requireTerms: true }).safeParse({
      ...base,
      acceptTerms: true,
    })
    assert.equal(withTerms.success, true)
  })

  it('fail: mismatched passwords or a missing acceptTerms under requireTerms do not parse', () => {
    const mismatch = registerSchema().safeParse({ ...base, confirmPassword: 'other-horse' })
    assert.equal(mismatch.success, false)
    assert.deepEqual(mismatch.error?.issues[0]?.path, ['confirmPassword'])

    const missing = registerSchema({ requireTerms: true }).safeParse(base)
    assert.equal(missing.success, false)
    assert.deepEqual(missing.error?.issues[0]?.path, ['acceptTerms'])

    const unchecked = registerSchema({ requireTerms: true }).safeParse({
      ...base,
      acceptTerms: false,
    })
    assert.equal(unchecked.success, false)
  })
})
