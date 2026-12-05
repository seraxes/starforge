import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { resolveEmitContent } from './emit-content'

describe('resolveEmitContent', () => {
  it('uses one-shot subject and body when both are present (success path)', () => {
    const result = resolveEmitContent({
      template: {
        subject: 'Stored {{name}}',
        bodyText: 'Stored body for {{name}}',
      },
      payload: { name: 'Ada' },
      oneShotSubject: 'Edited subject',
      oneShotBody: 'Edited body with staff changes',
    })
    assert.equal(result.usedOneShot, true)
    assert.equal(result.subject, 'Edited subject')
    assert.equal(result.text, 'Edited body with staff changes')
    assert.equal(result.html, undefined)
  })

  it('renders the stored template when one-shot fields are absent (failure of override)', () => {
    const result = resolveEmitContent({
      template: {
        subject: 'Hello {{name}}',
        bodyText: 'Body {{name}}',
      },
      payload: { name: 'Ada' },
    })
    assert.equal(result.usedOneShot, false)
    assert.equal(result.subject, 'Hello Ada')
    assert.equal(result.text, 'Body Ada')
  })
})
