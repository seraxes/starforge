import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { authBaseURLConfig, redirectOnPublicOrigin } from './base-url'

describe('auth public origin', () => {
  it('pass: a public site URL is the redirect origin and an allowed host', () => {
    const env: NodeJS.ProcessEnv = {
      NODE_ENV: 'test',
      BETTER_AUTH_URL: 'https://www.starforge.hu',
      NEXT_PUBLIC_APP_URL: 'https://www.starforge.hu',
    }
    const target = redirectOnPublicOrigin(
      '/admin',
      'https://localhost:3000/api/auth/admin-session',
      env,
    )
    assert.equal(target.href, 'https://www.starforge.hu/admin')
    const config = authBaseURLConfig(env)
    assert.equal(config.fallback, 'https://www.starforge.hu')
    assert.ok(config.allowedHosts.includes('www.starforge.hu'))
    assert.ok(config.allowedHosts.includes('starforge.hu'))
    assert.equal(config.allowedHosts.includes('localhost:*'), false)
  })

  it('fail: without a site URL the request origin is kept, and loopback stays local', () => {
    const target = redirectOnPublicOrigin('/admin', 'https://localhost:3000/login', {
      NODE_ENV: 'test',
    })
    assert.equal(target.origin, 'https://localhost:3000')
    const local = authBaseURLConfig({
      NODE_ENV: 'test',
      BETTER_AUTH_URL: 'http://localhost:3000',
    })
    assert.deepEqual(local.allowedHosts, ['localhost:*', '127.0.0.1:*'])
  })
})
