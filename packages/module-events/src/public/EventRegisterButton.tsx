'use client'

import React, { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

import { quickRegisterAction } from '../actions'

type Props = {
  eventId: string
  eventPath: string
  loginPath: string
  signedIn: boolean
  silent: boolean
  hasTiers: boolean
}

function loginHref(loginPath: string, eventPath: string): string {
  const base = loginPath.split('?')[0] || loginPath
  return `${base}?next=${encodeURIComponent(eventPath)}`
}

function formHref(eventPath: string): string {
  const base = eventPath.split('?')[0] || eventPath
  return `${base}?register=1`
}

/**
 * Header Register. Silent basic-data forms sign up without showing the form.
 * Extra-field forms open the registration dialog. Ticket types still need a pick
 * when signup is silent.
 */
export function EventRegisterButton({
  eventId,
  eventPath,
  loginPath,
  signedIn,
  silent,
  hasTiers,
}: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function onClick() {
    setError(null)
    if (!signedIn) {
      router.push(formHref(eventPath))
      return
    }
    if (!silent) {
      router.push(formHref(eventPath))
      return
    }
    if (hasTiers) {
      const tickets = document.querySelector('.sf-event-ticket-types')
      tickets?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    startTransition(async () => {
      try {
        const result = await quickRegisterAction(eventId, '')
        if (result.needsAuth) {
          router.push(loginHref(loginPath, eventPath))
          return
        }
        if (result.needsForm) {
          router.push(formHref(eventPath))
          return
        }
        if (result.error) {
          setError(result.error)
          return
        }
        if (
          result.redirectUrl &&
          result.redirectUrl.startsWith('/') &&
          !result.redirectUrl.startsWith('//')
        ) {
          window.location.assign(result.redirectUrl)
          return
        }
        router.refresh()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not register.')
      }
    })
  }

  return (
    <>
      <button
        type="button"
        className="sf-event-detail-action is-primary"
        disabled={pending}
        onClick={onClick}
      >
        {pending ? 'Registering…' : 'Register'}
      </button>
      {error ? (
        <p className="sf-event-ticket-types-error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  )
}
