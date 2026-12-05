'use client'

import React, { useActionState } from 'react'

import {
  moveLeavingToInactiveAction,
  type LeavingMoveActionState,
} from '@/core/company-home/actions'

const initial: LeavingMoveActionState = {}

/** Move to inactive — writes through Onboarding’s door only. */
export function LeavingMoveForm({ userId }: { userId: string }) {
  const [state, formAction, pending] = useActionState(moveLeavingToInactiveAction, initial)

  return (
    <form action={formAction} className="page-settings-actions">
      <input type="hidden" name="userId" value={userId} />
      {state.error ? (
        <p className="admin-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.ok && state.message ? (
        <p className="admin-inline-ok" role="status">
          {state.message}
        </p>
      ) : null}
      <button
        type="submit"
        className="gantry-toolbar-btn gantry-toolbar-btn-save"
        disabled={pending}
      >
        {pending ? 'Moving…' : 'Move to inactive'}
      </button>
    </form>
  )
}
