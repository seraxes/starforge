/**
 * Client-safe social OAuth provider ids and labels.
 * Credential reads stay in `social-sign-in.ts` (server-only).
 */

export const SOCIAL_PROVIDER_IDS = ['google', 'apple', 'facebook'] as const

export type SocialProviderId = (typeof SOCIAL_PROVIDER_IDS)[number]

const LABELS: Record<SocialProviderId, string> = {
  google: 'Google',
  apple: 'Apple',
  facebook: 'Facebook',
}

export function socialProviderLabel(id: SocialProviderId): string {
  return LABELS[id]
}

export function isSocialProviderId(value: string): value is SocialProviderId {
  return (SOCIAL_PROVIDER_IDS as readonly string[]).includes(value)
}

/** Login / link error query (`?error=google|apple|facebook|social`). */
export function parseSocialLoginError(
  error: string | undefined,
): SocialProviderId | 'social' | null {
  if (!error) return null
  if (error === 'social') return 'social'
  if (isSocialProviderId(error)) return error
  return null
}

export function socialLoginErrorMessage(
  error: SocialProviderId | 'social' | null,
): string | null {
  if (!error) return null
  if (error === 'social') {
    return 'Social sign-in was cancelled or failed. Try again or use email below.'
  }
  return `${socialProviderLabel(error)} sign-in was cancelled or failed. Try again or use email below.`
}

/** Account security row — safe to pass from server to client. */
export type ConnectedSignInView = {
  /** Better Auth `sf_accounts.id` (unlink body). */
  accountId: string
  providerId: string
  label: string
  kind: 'credential' | 'social'
  socialId?: SocialProviderId
}

export function socialLinkErrorMessage(
  error: string | undefined,
): string | null {
  const parsed = parseSocialLoginError(error)
  if (!parsed) return null
  if (parsed === 'social') {
    return 'Could not connect that sign-in method. Try again.'
  }
  return `Could not connect ${socialProviderLabel(parsed)}. Try again.`
}

export type LinkedAccountRow = {
  id: string
  providerId: string
  accountId: string
}

function linkedProviderLabel(providerId: string): string {
  if (providerId === 'credential') return 'Email & password'
  if (isSocialProviderId(providerId)) return socialProviderLabel(providerId)
  return providerId
}

/**
 * Rows for Account security: credential + linked social accounts.
 * `canUnlinkAny` is false when this is the only remaining sign-in method.
 */
export function buildConnectedSignInViews(
  linked: LinkedAccountRow[],
): { rows: ConnectedSignInView[]; canUnlinkAny: boolean } {
  const rows: ConnectedSignInView[] = linked.map((row) => {
    if (isSocialProviderId(row.providerId)) {
      return {
        accountId: row.id,
        providerId: row.providerId,
        label: linkedProviderLabel(row.providerId),
        kind: 'social',
        socialId: row.providerId,
      }
    }
    return {
      accountId: row.id,
      providerId: row.providerId,
      label: linkedProviderLabel(row.providerId),
      kind: 'credential',
    }
  })
  rows.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'credential' ? -1 : 1
    return a.label.localeCompare(b.label)
  })
  return { rows, canUnlinkAny: linked.length > 1 }
}

/** Configured social providers that are not yet linked. */
export function listLinkableSocialProviders(
  configured: SocialProviderId[],
  linked: LinkedAccountRow[],
): SocialProviderId[] {
  const linkedSocial = new Set(
    linked.map((row) => row.providerId).filter(isSocialProviderId),
  )
  return configured.filter((id) => !linkedSocial.has(id))
}
