import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { describe, it } from 'node:test'

import { verifyDocusignConnectHmac } from './docusign-webhook'

describe('verifyDocusignConnectHmac', () => {
  it('accepts a valid signature once', () => {
    const secret = 'connect-secret'
    const body = '{"envelopeId":"env-1","status":"completed"}'
    const sig = createHmac('sha256', secret).update(body, 'utf8').digest('base64')
    assert.equal(verifyDocusignConnectHmac(body, sig, secret), true)
  })

  it('rejects a bad signature', () => {
    const secret = 'connect-secret'
    const body = '{"envelopeId":"env-1","status":"completed"}'
    assert.equal(verifyDocusignConnectHmac(body, 'not-valid', secret), false)
  })
})