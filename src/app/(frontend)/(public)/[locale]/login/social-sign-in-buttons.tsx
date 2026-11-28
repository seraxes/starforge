'use client'

import React, { useState } from 'react'

import { authClient } from '@/core/auth/client'
import {
  socialProviderLabel,
  type SocialProviderId,
} from '@/core/auth/social-providers'

/**
 * Continues with configured social providers via Better Auth `signIn.social`.
 * Render only when the server passed provider ids (env credentials set).
 * Does not read client secrets.
 */
export function SocialSignInButtons({
  providers,
  callbackURL = '/',
  errorPath = '/login',
}: {
  providers: SocialProviderId[]
  /** Safe same-origin path after OAuth returns. */
  callbackURL?: string
  /** Path for `errorCallbackURL` (public `/login` or `/admin/login`). */
  errorPath?: string
}) {
  const [pending, setPending] = useState<SocialProviderId | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!providers.length) return null

  async function continueWith(provider: SocialProviderId) {
    setPending(provider)
    setError(null)
    try {
      const result = await authClient.signIn.social({
        provider,
        callbackURL,
        errorCallbackURL: `${errorPath}?error=${encodeURIComponent(provider)}&next=${encodeURIComponent(callbackURL)}`,
      })
      if (result.error) {
        setError(result.error.message || `${socialProviderLabel(provider)} sign-in failed.`)
        setPending(null)
      }
      // On success Better Auth redirects — leave pending set.
    } catch {
      setError(`${socialProviderLabel(provider)} sign-in failed. Try again or use email.`)
      setPending(null)
    }
  }

  return (
    <div className="auth-social">
      {error ? (
        <p className="auth-error" role="alert">
          {error}
        </p>
      ) : null}
      {providers.map((provider) => (
        <button
          key={provider}
          type="button"
          className="gantry-btn"
          disabled={pending !== null}
          onClick={() => void continueWith(provider)}
        >
          {pending === provider
            ? 'Redirecting…'
            : `Continue with ${socialProviderLabel(provider)}`}
        </button>
      ))}
    </div>
  )
}
