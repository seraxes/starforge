/**
 * Env credential gates for Better Auth `socialProviders`.
 * Safe for Node unit tests. App code should import via `social-sign-in.ts`
 * (`server-only`) so client bundles do not pull these helpers.
 */

import { importPKCS8, SignJWT } from 'jose'

import {
  SOCIAL_PROVIDER_IDS,
  type SocialProviderId,
} from './social-providers'

type OAuthClientPair = {
  clientId: string
  clientSecret: string
}

export type AppleOAuthCredentials = {
  clientId: string
  teamId: string
  keyId: string
  privateKey: string
}

/** Env bag for tests and `process.env` (ProcessEnv rejects plain object literals). */
export type SocialEnvBag = Record<string, string | undefined>

function envTrim(env: SocialEnvBag, key: string): string {
  return (env[key] ?? '').trim()
}

/** Normalize PKCS8 PEM stored with literal `\n` escapes in env files. */
export function normalizeApplePrivateKey(raw: string): string {
  return raw.replace(/\\n/g, '\n').trim()
}

/**
 * Google OAuth — both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` required.
 * Never pass the secret into client components.
 */
export function readGoogleOAuthCredentials(
  env: SocialEnvBag = process.env,
): OAuthClientPair | null {
  const clientId = envTrim(env, 'GOOGLE_CLIENT_ID')
  const clientSecret = envTrim(env, 'GOOGLE_CLIENT_SECRET')
  if (!clientId || !clientSecret) return null
  return { clientId, clientSecret }
}

/**
 * Facebook OAuth — both `FACEBOOK_CLIENT_ID` and `FACEBOOK_CLIENT_SECRET` required.
 */
export function readFacebookOAuthCredentials(
  env: SocialEnvBag = process.env,
): OAuthClientPair | null {
  const clientId = envTrim(env, 'FACEBOOK_CLIENT_ID')
  const clientSecret = envTrim(env, 'FACEBOOK_CLIENT_SECRET')
  if (!clientId || !clientSecret) return null
  return { clientId, clientSecret }
}

/**
 * Apple Sign In — Services ID + team + key id + PKCS8 private key.
 * Client secret JWT is generated at runtime (see `generateAppleClientSecret`).
 */
export function readAppleOAuthCredentials(
  env: SocialEnvBag = process.env,
): AppleOAuthCredentials | null {
  const clientId = envTrim(env, 'APPLE_CLIENT_ID')
  const teamId = envTrim(env, 'APPLE_TEAM_ID')
  const keyId = envTrim(env, 'APPLE_KEY_ID')
  const privateKeyRaw = envTrim(env, 'APPLE_PRIVATE_KEY')
  if (!clientId || !teamId || !keyId || !privateKeyRaw) return null
  return {
    clientId,
    teamId,
    keyId,
    privateKey: normalizeApplePrivateKey(privateKeyRaw),
  }
}

export function isSocialProviderConfigured(
  id: SocialProviderId,
  env: SocialEnvBag = process.env,
): boolean {
  switch (id) {
    case 'google':
      return readGoogleOAuthCredentials(env) !== null
    case 'facebook':
      return readFacebookOAuthCredentials(env) !== null
    case 'apple':
      return readAppleOAuthCredentials(env) !== null
  }
}

/** Providers with full env credentials — order matches `SOCIAL_PROVIDER_IDS`. */
export function listConfiguredSocialProviders(
  env: SocialEnvBag = process.env,
): SocialProviderId[] {
  return SOCIAL_PROVIDER_IDS.filter((id) => isSocialProviderConfigured(id, env))
}

/** Site Chrome social offer toggles (Auth settings). */
export type SocialSignInToggles = {
  authGoogleSignInEnabled: boolean
  authAppleSignInEnabled: boolean
  authFacebookSignInEnabled: boolean
}

export function isSocialProviderToggleOn(
  id: SocialProviderId,
  toggles: SocialSignInToggles,
): boolean {
  switch (id) {
    case 'google':
      return toggles.authGoogleSignInEnabled
    case 'apple':
      return toggles.authAppleSignInEnabled
    case 'facebook':
      return toggles.authFacebookSignInEnabled
  }
}

/**
 * Providers to show on login / Account security Connect:
 * env credentials present AND Site Chrome toggle on.
 */
export function listOfferedSocialProviders(
  toggles: SocialSignInToggles,
  env: SocialEnvBag = process.env,
): SocialProviderId[] {
  return SOCIAL_PROVIDER_IDS.filter(
    (id) =>
      isSocialProviderConfigured(id, env) && isSocialProviderToggleOn(id, toggles),
  )
}

/** @deprecated Prefer `isSocialProviderConfigured('google')`. */
export function isGoogleSignInConfigured(
  env: SocialEnvBag = process.env,
): boolean {
  return isSocialProviderConfigured('google', env)
}

/**
 * Apple client secret JWT (ES256). Max useful lifetime ~6 months per Apple.
 * Regenerated on each Better Auth provider resolve.
 */
export async function generateAppleClientSecret(
  creds: AppleOAuthCredentials,
): Promise<string> {
  const key = await importPKCS8(creds.privateKey, 'ES256')
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: creds.keyId })
    .setIssuer(creds.teamId)
    .setSubject(creds.clientId)
    .setAudience('https://appleid.apple.com')
    .setIssuedAt(now)
    .setExpirationTime(now + 180 * 24 * 60 * 60)
    .sign(key)
}

export const APPLE_TRUSTED_ORIGIN = 'https://appleid.apple.com'

/** App origins plus Apple when Sign in with Apple is configured. */
export function authSocialTrustedOrigins(
  appOrigins: string[],
  env: SocialEnvBag = process.env,
): string[] {
  if (!isSocialProviderConfigured('apple', env)) return appOrigins
  if (appOrigins.includes(APPLE_TRUSTED_ORIGIN)) return appOrigins
  return [...appOrigins, APPLE_TRUSTED_ORIGIN]
}

/**
 * Better Auth `socialProviders` object — only keys with credentials.
 * Empty object when nothing is configured (caller should omit the option).
 */
export function buildSocialProvidersConfig(env: SocialEnvBag = process.env) {
  const google = readGoogleOAuthCredentials(env)
  const facebook = readFacebookOAuthCredentials(env)
  const apple = readAppleOAuthCredentials(env)
  return {
    ...(google
      ? {
          google: {
            clientId: google.clientId,
            clientSecret: google.clientSecret,
          },
        }
      : {}),
    ...(facebook
      ? {
          facebook: {
            clientId: facebook.clientId,
            clientSecret: facebook.clientSecret,
          },
        }
      : {}),
    ...(apple
      ? {
          apple: async () => ({
            clientId: apple.clientId,
            clientSecret: await generateAppleClientSecret(apple),
          }),
        }
      : {}),
  }
}
