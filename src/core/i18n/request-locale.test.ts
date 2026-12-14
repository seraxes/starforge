import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { localeForPublicRequest } from './request-locale'

describe('localeForPublicRequest', () => {
  it('uses the URL prefix when the intl header stayed on the default', () => {
    assert.equal(
      localeForPublicRequest({ requested: 'en', pathname: '/hu/feed' }),
      'hu',
    )
    assert.equal(
      localeForPublicRequest({ requested: 'en', pathname: 'hu/feed/groups' }),
      'hu',
    )
  })

  it('falls back to the default when the path and header have no locale', () => {
    assert.equal(
      localeForPublicRequest({ requested: 'not a locale', pathname: '/about' }),
      'en',
    )
    assert.equal(localeForPublicRequest({ requested: '', pathname: '/admin' }), 'en')
    assert.equal(localeForPublicRequest({ requested: null, pathname: null }), 'en')
  })

  it('uses the header when the path has no locale prefix', () => {
    assert.equal(
      localeForPublicRequest({ requested: 'hu', pathname: '/feed' }),
      'hu',
    )
  })
})
