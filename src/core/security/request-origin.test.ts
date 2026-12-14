import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { requestPublicOrigin, requestPublicUrl } from './request-origin'

function req(url: string, headers: Record<string, string>): Request {
  return new Request(url, { headers })
}

describe('requestPublicOrigin', () => {
  it('uses x-forwarded-host and proto when proxy hops are trusted', () => {
    const origin = requestPublicOrigin(
      req('http://127.0.0.1:3000/api/media/abc', {
        host: '127.0.0.1:3000',
        'x-forwarded-host': 'www.starforge.hu',
        'x-forwarded-proto': 'https',
      }),
      { STARFORGE_TRUSTED_PROXY_HOPS: '1' },
    )
    assert.equal(origin, 'https://www.starforge.hu')
  })

  it('ignores forwarded host when proxy hops are unset', () => {
    const origin = requestPublicOrigin(
      req('http://127.0.0.1:3000/api/media/abc', {
        host: '192.168.1.10:3000',
        'x-forwarded-host': 'evil.example',
        'x-forwarded-proto': 'https',
      }),
      {},
    )
    assert.equal(origin, 'http://192.168.1.10:3000')
  })

  it('falls back to Host when forwarded host is absent', () => {
    const origin = requestPublicOrigin(
      req('http://127.0.0.1:3000/api/media/abc', {
        host: 'www.starforge.hu',
        'x-forwarded-proto': 'https',
      }),
      { STARFORGE_TRUSTED_PROXY_HOPS: '1' },
    )
    assert.equal(origin, 'https://www.starforge.hu')
  })

  it('keeps LAN hosts on the browser origin for CSP', () => {
    const origin = requestPublicOrigin(
      req('http://192.168.1.10:3000/api/media/abc', {
        host: '192.168.1.10:3000',
      }),
      {},
    )
    assert.equal(origin, 'http://192.168.1.10:3000')
  })
})

describe('requestPublicUrl', () => {
  it('builds an absolute file URL on the public origin, not listen-address req.url', () => {
    const url = requestPublicUrl(
      req('http://localhost:3000/api/media/abc', {
        host: '127.0.0.1:3000',
        'x-forwarded-host': 'www.starforge.hu',
        'x-forwarded-proto': 'https',
      }),
      '/api/media/file/general/photo.webp',
      { STARFORGE_TRUSTED_PROXY_HOPS: '1' },
    )
    assert.equal(url.href, 'https://www.starforge.hu/api/media/file/general/photo.webp')
  })
})
