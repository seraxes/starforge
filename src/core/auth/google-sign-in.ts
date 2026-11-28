import 'server-only'

/**
 * Thin re-exports — prefer `@/core/auth/social-sign-in`.
 * Kept so older imports keep compiling.
 */
export {
  isGoogleSignInConfigured,
  readGoogleOAuthCredentials,
} from './social-sign-in'
