import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { offlineRewriteUrl } from './offline'

describe('offline rewrite url', () => {
  it('pass: loopback https becomes plain http so Next does not TLS-proxy itself', () => {
    const url = offlineRewriteUrl(new URL('https://localhost:3000/en?x=1'))
    assert.equal(url.toString(), 'http://localhost:3000/site-offline')
  })

  it('pass: 127.0.0.1 keeps its port and drops the query', () => {
    const url = offlineRewriteUrl(new URL('https://127.0.0.1:3000/hu/about?q=1'))
    assert.equal(url.protocol, 'http:')
    assert.equal(url.hostname, '127.0.0.1')
    assert.equal(url.port, '3000')
    assert.equal(url.pathname, '/site-offline')
    assert.equal(url.search, '')
  })

  it('fail: a public https host stays https', () => {
    const url = offlineRewriteUrl(new URL('https://www.starforge.hu/en'))
    assert.equal(url.protocol, 'https:')
    assert.equal(url.hostname, 'www.starforge.hu')
    assert.equal(url.pathname, '/site-offline')
  })
})
