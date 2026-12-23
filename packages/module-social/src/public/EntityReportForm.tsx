'use client'

import React, { useActionState, useEffect } from 'react'
import { useRouter } from 'next/navigation'

import {
  reportGroupAction,
  reportPageAction,
  type SocialGroupReportActionState,
  type SocialPageReportActionState,
} from '../actions'

const groupInitial: SocialGroupReportActionState = {}
const pageInitial: SocialPageReportActionState = {}

/** Group or page surface report. Surfaces the matching action error. */
export function EntityReportForm({
  kind,
  targetId,
  reasons,
}: {
  kind: 'group' | 'page'
  targetId: string
  reasons: Array<{ reason: string; label: string }>
}) {
  const router = useRouter()
  const [groupState, groupAction, groupPending] = useActionState(
    reportGroupAction,
    groupInitial,
  )
  const [pageState, pageAction, pagePending] = useActionState(
    reportPageAction,
    pageInitial,
  )
  const state = kind === 'group' ? groupState : pageState
  const action = kind === 'group' ? groupAction : pageAction
  const pending = kind === 'group' ? groupPending : pagePending

  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, router])

  return (
    <form action={action} className="sf-social-follow-action">
      <input
        type="hidden"
        name={kind === 'group' ? 'groupId' : 'pageId'}
        value={targetId}
      />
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
