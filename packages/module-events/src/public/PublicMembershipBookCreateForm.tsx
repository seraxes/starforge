'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import {
  createPublicMembershipBookAction,
  type EventsPublicActionState,
} from '../public-actions'
import { publicEventsBookEditPath } from '../public-manage'

type Props = {
  locale: string
}

const initial: EventsPublicActionState = {}

export function PublicMembershipBookCreateForm({ locale }: Props) {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [state, formAction, pending] = useActionState(
    createPublicMembershipBookAction,
    initial,
  )

  useEffect(() => {
    if (state.ok && state.id) {
      router.push(`/${locale}${publicEventsBookEditPath(state.id)}`)
      router.refresh()
    }
  }, [state, router, locale])

  return (
    <form action={formAction} className="sf-events-manage-basic">
      <label className="settings-field">
        <span>New book title</span>
        <input
          name="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
        />
      </label>
      {state.error ? (
        <p className="sf-events-manage-error" role="alert">
          {state.error}
        </p>
      ) : null}
      <div className="sf-events-manage-actions">
        <button
          type="submit"
          className="sf-public-btn sf-public-btn-primary"
          disabled={pending}
        >
          Create book
        </button>
      </div>
    </form>
  )
}
