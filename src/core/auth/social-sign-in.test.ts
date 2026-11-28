import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  APPLE_TRUSTED_ORIGIN,
  authSocialTrustedOrigins,
  buildSocialProvidersConfig,
  isSocialProviderConfigured,
  listConfiguredSocialProviders,
  listOfferedSocialProviders,
  normalizeApplePrivateKey,
  readAppleOAuthCredentials,
  readFacebookOAuthCredentials,
  readGoogleOAuthCredentials,
  type SocialSignInToggles,
} from './social-oauth-credentials'
import {
  buildConnectedSignInViews,
  listLinkableSocialProviders,
  parseSocialLoginError,
  socialLinkErrorMessage,
  socialLoginErrorMessage,
  socialProviderLabel,
  type LinkedAccountRow,
} from './social-providers'

describe('social OAuth credential gates', () => {
  it('Google stays off when either env key is missing', () => {
    assert.equal(readGoogleOAuthCredentials({}), null)
    assert.equal(readGoogleOAuthCredentials({ GOOGLE_CLIENT_ID: 'id' }), null)
    assert.equal(
      readGoogleOAuthCredentials({ GOOGLE_CLIENT_SECRET: 'secret' }),
      null,
    )
    assert.equal(isSocialProviderConfigured('google', {}), false)
  })

  it('Google turns on when both env keys are set', () => {
    const env = {
      GOOGLE_CLIENT_ID: ' gid ',
      GOOGLE_CLIENT_SECRET: ' gsecret ',
    }
    assert.deepEqual(readGoogleOAuthCredentials(env), {
      clientId: 'gid',
      clientSecret: 'gsecret',
    })
    assert.equal(isSocialProviderConfigured('google', env), true)
  })

  it('Facebook stays off on partial env and on when both are set', () => {
    assert.equal(readFacebookOAuthCredentials({ FACEBOOK_CLIENT_ID: 'id' }), null)
    const env = {
      FACEBOOK_CLIENT_ID: 'fid',
      FACEBOOK_CLIENT_SECRET: 'fsecret',
    }
    assert.deepEqual(readFacebookOAuthCredentials(env), {
      clientId: 'fid',
      clientSecret: 'fsecret',
    })
  })

  it('Apple needs all four keys', () => {
    assert.equal(
      readAppleOAuthCredentials({
        APPLE_CLIENT_ID: 'svc',
        APPLE_TEAM_ID: 'team',
        APPLE_KEY_ID: 'kid',
      }),
      null,
    )
    const env = {
      APPLE_CLIENT_ID: 'svc.id',
      APPLE_TEAM_ID: 'TEAM',
      APPLE_KEY_ID: 'KEY',
      APPLE_PRIVATE_KEY:
        '-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----',
    }
    const creds = readAppleOAuthCredentials(env)
    assert.ok(creds)
    assert.equal(creds.clientId, 'svc.id')
    assert.equal(creds.teamId, 'TEAM')
    assert.equal(creds.keyId, 'KEY')
    assert.equal(
      creds.privateKey,
      '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----',
    )
  })

  it('normalizeApplePrivateKey expands literal newlines', () => {
    assert.equal(normalizeApplePrivateKey('a\\nb\\nc'), 'a\nb\nc')
  })

  it('listConfiguredSocialProviders returns only fully configured ids', () => {
    assert.deepEqual(listConfiguredSocialProviders({}), [])
    assert.deepEqual(
      listConfiguredSocialProviders({
        GOOGLE_CLIENT_ID: 'g',
        GOOGLE_CLIENT_SECRET: 'gs',
        FACEBOOK_CLIENT_ID: 'f',
        FACEBOOK_CLIENT_SECRET: 'fs',
      }),
      ['google', 'facebook'],
    )
  })

  it('buildSocialProvidersConfig omits unconfigured providers', () => {
    assert.deepEqual(buildSocialProvidersConfig({}), {})
    const withGoogle = buildSocialProvidersConfig({
      GOOGLE_CLIENT_ID: 'g',
      GOOGLE_CLIENT_SECRET: 'gs',
    })
    assert.ok('google' in withGoogle)
    assert.equal('facebook' in withGoogle, false)
    assert.equal('apple' in withGoogle, false)
  })

  it('authSocialTrustedOrigins adds Apple only when configured', () => {
    const base = ['http://localhost:3000']
    assert.deepEqual(authSocialTrustedOrigins(base, {}), base)
    assert.deepEqual(
      authSocialTrustedOrigins(base, {
        APPLE_CLIENT_ID: 'svc',
        APPLE_TEAM_ID: 't',
        APPLE_KEY_ID: 'k',
        APPLE_PRIVATE_KEY: 'pem',
      }),
      [...base, APPLE_TRUSTED_ORIGIN],
    )
  })

  it('listOfferedSocialProviders requires env credentials and Chrome toggle', () => {
    const allOn: SocialSignInToggles = {
      authGoogleSignInEnabled: true,
      authAppleSignInEnabled: true,
      authFacebookSignInEnabled: true,
    }
    const googleOff: SocialSignInToggles = {
      ...allOn,
      authGoogleSignInEnabled: false,
    }
    const env = {
      GOOGLE_CLIENT_ID: 'g',
      GOOGLE_CLIENT_SECRET: 'gs',
      FACEBOOK_CLIENT_ID: 'f',
      FACEBOOK_CLIENT_SECRET: 'fs',
    }
    assert.deepEqual(listOfferedSocialProviders(allOn, {}), [])
    assert.deepEqual(listOfferedSocialProviders(allOn, env), ['google', 'facebook'])
    assert.deepEqual(listOfferedSocialProviders(googleOff, env), ['facebook'])
  })
})

describe('social provider labels and errors', () => {
  it('labels and login error parsing', () => {
    assert.equal(socialProviderLabel('google'), 'Google')
    assert.equal(parseSocialLoginError('magic_link'), null)
    assert.equal(parseSocialLoginError('apple'), 'apple')
    assert.match(socialLoginErrorMessage('facebook') ?? '', /Facebook/)
    assert.match(socialLinkErrorMessage('google') ?? '', /Google/)
  })
})

describe('connected sign-in views', () => {
  it('sorts credential first and refuses unlink when only one method', () => {
    const linked: LinkedAccountRow[] = [
      { id: 'a1', providerId: 'google', accountId: 'g1' },
    ]
    const one = buildConnectedSignInViews(linked)
    assert.equal(one.canUnlinkAny, false)
    assert.equal(one.rows[0]?.kind, 'social')

    const two = buildConnectedSignInViews([
      { id: 'a2', providerId: 'credential', accountId: 'u1' },
      { id: 'a1', providerId: 'google', accountId: 'g1' },
    ])
    assert.equal(two.canUnlinkAny, true)
    assert.equal(two.rows[0]?.kind, 'credential')
    assert.deepEqual(listLinkableSocialProviders(['google', 'apple'], linked), [
      'apple',
    ])
  })
})
