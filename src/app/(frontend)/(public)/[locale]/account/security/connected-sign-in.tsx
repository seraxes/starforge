'use client'

import React, { useActionState, useState } from 'react'

import {
  unlinkSocialAccountAction,
  type UnlinkSocialAccountActionState,
} from '@/core/auth/account-actions'
import { authClient } from '@/core/auth/client'
import {
  socialProviderLabel,
  type ConnectedSignInView,
  type SocialProviderId,
} from '@/core/auth/social-providers'

const unlinkInitial: UnlinkSocialAccountActionState = {}

/**
 * Account security — list linked methods, Connect via OAuth, Unlink when safe.
 */
export function ConnectedSignInSection({
  rows,
  canUnlinkAny,
  linkableProviders,
  linkError,
}: {
  rows: ConnectedSignInView[]
  canUnlinkAny: boolean
  linkableProviders: SocialProviderId[]
  /** From `?error=` after a failed link redirect. */
  linkError?: string | null
}) {
  const [unlinkState, unlinkAction, unlinkPending] = useActionState(
    unlinkSocialAccountAction,
    unlinkInitial,
  )
  const [linkPending, setLinkPending] = useState<SocialProviderId | null>(null)
  const [linkClientError, setLinkClientError] = useState<string | null>(null)

  async function connectProvider(provider: SocialProviderId) {
    setLinkPending(provider)
    setLinkClientError(null)
    try {
      const result = await authClient.linkSocial({
        provider,
        callbackURL: '/account/security',
        errorCallbackURL: `/account/security?error=${encodeURIComponent(provider)}`,
      })
      if (result.error) {
        setLinkClientError(
          result.error.message || `Could not connect ${socialProviderLabel(provider)}.`,
        )
        setLinkPending(null)
      }
    } catch {
      setLinkClientError(
        `Could not connect ${socialProviderLabel(provider)}. Try again.`,
      )
      setLinkPending(null)
    }
  }

  const alert = unlinkState.error || linkClientError || linkError || null
  const notice = unlinkState.ok ? 'Sign-in method unlinked.' : null

  if (!rows.length && !linkableProviders.length) {
    return null
  }

  return (
    <section className="auth-connected-sign-in" aria-labelledby="auth-connected-heading">
      <h2 id="auth-connected-heading" className="auth-account-data-title">
        Connected sign-in
      </h2>
      <p className="auth-hint">
        Link Google, Apple, or Facebook when those providers are configured for this site. Keep at
        least one way to sign in.
      </p>
      {alert ? (
        <p className="auth-error" role="alert">
          {alert}
        </p>
      ) : null}
      {notice ? (
        <p className="auth-success" role="status">
          {notice}
        </p>
      ) : null}

      <ul className="auth-connected-list">
        {rows.map((row) => (
          <li key={row.accountId} className="auth-connected-row">
            <span>
              <strong>{row.label}</strong>
              {row.kind === 'credential' ? (
                <span className="auth-hint"> — password sign-in</span>
              ) : (
                <span className="auth-hint"> — connected</span>
              )}
            </span>
            {row.kind === 'social' ? (
              <form action={unlinkAction}>
                <input type="hidden" name="accountId" value={row.accountId} />
                <button
                  type="submit"
                  className="gantry-btn"
                  disabled={!canUnlinkAny || unlinkPending}
                  title={
                    canUnlinkAny
                      ? undefined
                      : 'Keep at least one sign-in method'
                  }
                >
                  {unlinkPending ? 'Unlinking…' : 'Unlink'}
                </button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>

      {linkableProviders.length ? (
        <div className="auth-social auth-connected-link">
          {linkableProviders.map((provider) => (
            <button
              key={provider}
              type="button"
              className="gantry-btn"
              disabled={linkPending !== null || unlinkPending}
              onClick={() => void connectProvider(provider)}
            >
              {linkPending === provider
                ? 'Redirecting…'
                : `Connect ${socialProviderLabel(provider)}`}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  )
}
