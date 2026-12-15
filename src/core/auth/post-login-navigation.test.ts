import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { postLoginDocumentHref, safeDocumentHref } from './post-login-navigation'

describe('post-login document navigation', () => {
  it('pass: /admin is a browser hop through the admin session route', () => {
    assert.equal(
      postLoginDocumentHref('/admin'),
      '/api/auth/admin-session?next=%2Fadmin',
    )
    assert.equal(
      postLoginDocumentHref('/admin/settings'),
      '/api/auth/admin-session?next=%2Fadmin%2Fsettings',
    )
  })

  it('pass: legacy /cms bookmarks land on /admin through the same hop', () => {
    assert.equal(
      postLoginDocumentHref('/cms'),
      '/api/auth/admin-session?next=%2Fadmin',
    )
    assert.equal(
      postLoginDocumentHref('/cms/pages'),
      '/api/auth/admin-session?next=%2Fadmin',
    )
  })

  it('fail: a public next path is not a document hop', () => {
    assert.equal(postLoginDocumentHref('/'), null)
    assert.equal(postLoginDocumentHref('/account'), null)
  })

  it('fail: an off-site next is not a document hop', () => {
    assert.equal(postLoginDocumentHref('//evil.example/admin'), null)
    assert.equal(postLoginDocumentHref('https://www.starforge.hu/admin'), null)
    assert.equal(safeDocumentHref('https://www.starforge.hu/admin'), null)
    assert.equal(safeDocumentHref('//admin'), null)
  })
})
