'use client'

import React, { useActionState, useEffect } from 'react'
import { useRouter } from 'next/navigation'

import {
  reportMemberAction,
  type SocialMemberReportActionState,
} from '../actions'

const initial: SocialMemberReportActionState = {}

/** Profile-header member report. Surfaces `reportMemberAction` errors. */
export function MemberReportForm({
  userId,
  reasons,
}: {
  userId: string
  reasons: Array<{ reason: string; label: string }>
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(reportMemberAction, initial)

  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, router])

  return (
    <form action={action} className="sf-social-follow-action">
      <input type="hidden" name="userId" value={userId} />
      {reasons.map((row) => (
        <button
          key={row.reason}
          type="submit"
          name="reason"
          value={row.reason}
          className="sf-social-follow-btn"
          disabled={pending}
        >
          {row.label}
        </button>
      ))}
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  )
}
