import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { describe, it } from 'node:test'

import {
  docusignConnectProviderId,
  verifyDocusignConnectHmac,
} from './docusign-webhook'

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

  it('uses the overlay QES adapter id and keeps docusign otherwise', () => {
    assert.equal(docusignConnectProviderId('docusign-eu-qes'), 'docusign-eu-qes')
    assert.equal(docusignConnectProviderId('docusign'), 'docusign')
    assert.equal(docusignConnectProviderId(''), 'docusign')
    assert.equal(docusignConnectProviderId('noop'), 'docusign')
  })
})