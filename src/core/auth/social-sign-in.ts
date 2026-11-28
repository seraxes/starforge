import 'server-only'

/**
 * Server door for social OAuth credentials.
 * Client UI must only import `@/core/auth/social-providers` (ids / labels).
 */

export type { SocialProviderId } from './social-providers'
export {
  SOCIAL_PROVIDER_IDS,
  isSocialProviderId,
  socialProviderLabel,
} from './social-providers'

export type {
  AppleOAuthCredentials,
  SocialSignInToggles,
} from './social-oauth-credentials'
export {
  APPLE_TRUSTED_ORIGIN,
  authSocialTrustedOrigins,
  buildSocialProvidersConfig,
  generateAppleClientSecret,
  isGoogleSignInConfigured,
  isSocialProviderConfigured,
  isSocialProviderToggleOn,
  listConfiguredSocialProviders,
  listOfferedSocialProviders,
  normalizeApplePrivateKey,
  readAppleOAuthCredentials,
  readFacebookOAuthCredentials,
  readGoogleOAuthCredentials,
} from './social-oauth-credentials'
