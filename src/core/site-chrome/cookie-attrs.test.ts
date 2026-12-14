import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shouldUseSecureCookies } from '@/core/security/secure-cookies'
import {
  applySiteChromeCookieAttributes,
  copySiteChromeCookieAttributes,
  onSiteChromeCookieAttributesApplied,
} from './cookie-attrs'

test('copy writes domain and path without setting maxAge or expires', () => {
  applySiteChromeCookieAttributes({ cookieDomain: 'example.com', cookiePath: '/app' })
  const attributes: Record<string, unknown> = {}
  copySiteChromeCookieAttributes(attributes)
  assert.equal(attributes.domain, 'example.com')
  assert.equal(attributes.path, '/app')
  assert.equal('maxAge' in attributes, false)
  assert.equal('expires' in attributes, false)
})

test('empty domain removes domain, path stays "/", secure follows shouldUseSecureCookies', () => {
  applySiteChromeCookieAttributes({ cookieDomain: '', cookiePath: '/' })
  const secure = shouldUseSecureCookies()
  const attributes: Record<string, unknown> = { domain: 'old.example.com', path: '/', secure }
  copySiteChromeCookieAttributes(attributes)
  assert.equal('domain' in attributes, false)
  assert.equal(attributes.path, '/')
  assert.equal(attributes.secure, secure)
})

test('apply runs registered listeners onto their attribute objects', async () => {
  const attributes: Record<string, unknown> = { domain: 'old.example.com' }
  const stop = onSiteChromeCookieAttributesApplied(async () => {
    copySiteChromeCookieAttributes(attributes)
  })
  try {
    applySiteChromeCookieAttributes({ cookieDomain: 'example.com', cookiePath: 'app' })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(attributes.domain, 'example.com')
    assert.equal(attributes.path, '/app')
  } finally {
    stop()
  }
})

test('a failing listener is logged and does not throw from apply', async () => {
  const originalError = console.error
  const logged: unknown[] = []
  console.error = (...args: unknown[]) => {
    logged.push(args)
  }
  const stop = onSiteChromeCookieAttributesApplied(() => {
    throw new Error('boom')
  })
  try {
    assert.doesNotThrow(() => applySiteChromeCookieAttributes({ cookieDomain: '' }))
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(logged.length, 1)
  } finally {
    stop()
    console.error = originalError
  }
})
