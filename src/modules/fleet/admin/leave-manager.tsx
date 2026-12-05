'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

import { createLeaveAction, type FleetActionState } from '../actions'

const initial: FleetActionState = { ok: false }

function Feedback({ state }: { state: FleetActionState }) {
  if (state.error) {
    return (
      <p className="admin-inline-error" role="alert">
        {state.error}
      </p>
    )
  }
  if (state.ok) {
    return (
      <p className="admin-inline-ok" role="status">
        Leave saved.
      </p>
    )
  }
  return null
}

export function LeaveManager({
  leave,
}: {
  leave: Array<{ id: string; userId: string; date: string }>
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(createLeaveAction, initial)
  const [createOpen, setCreateOpen] = useState(false)
  const [formKey, setFormKey] = useState(0)

  useNotifySavedOnOk(state)

  function resetCreate() {
    setCreateOpen(false)
    setFormKey((k) => k + 1)
  }

  useEffect(() => {
    if (!state.ok) return
    resetCreate()
    router.refresh()
  }, [state.ok, router])

  return (
    <div className="admin-settings-mosaic">
      <section
        className={`outlines-create sf-events-add-panel${createOpen ? ' is-open' : ''}`}
        aria-label="Add leave"
      >
        <div className="sf-events-add-bar">
          <button
            type="button"
            className={`gantry-toolbar-btn${createOpen ? ' gantry-toolbar-btn-muted' : ' gantry-toolbar-btn-save'}`}
            aria-expanded={createOpen}
            aria-controls="sf-fleet-leave-add-form"
            onClick={() => {
              if (createOpen) resetCreate()
              else setCreateOpen(true)
            }}
          >
            {createOpen ? 'Close' : 'Add +'}
          </button>
          {!createOpen ? (
            <p className="settings-hint sf-events-add-hint">
              One leave day per user. Blocks a new occupying booking; does not cancel an existing
              shift.
            </p>
          ) : null}
        </div>

        {createOpen ? (
          <form
            key={formKey}
            id="sf-fleet-leave-add-form"
            action={action}
            className="sf-events-form-mosaic sf-events-add-form"
          >
            <label className="settings-field">
              <span>User id</span>
              <input name="userId" required disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Date</span>
              <input name="date" type="date" required disabled={pending} />
            </label>
            <div className="sf-events-form-actions page-settings-actions">
              <button
                type="button"
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                disabled={pending}
                onClick={resetCreate}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="gantry-toolbar-btn gantry-toolbar-btn-save"
                disabled={pending}
              >
                {pending ? 'Saving…' : 'Save'}
              </button>
            </div>
            <Feedback state={state} />
          </form>
        ) : null}
      </section>

      {leave.length === 0 ? (
        <section className="outlines-create" aria-label="Leave list">
          <h3>No leave rows yet</h3>
          <p className="admin-empty">
            Use <strong>Add +</strong> to record a leave day.
          </p>
        </section>
      ) : (
        <section className="outlines-create" aria-label="Leave list">
          <h3>Leave days</h3>
          <div className="outlines-table-wrap">
            <table className="outlines-table">
              <thead>
                <tr>
                  <th scope="col">User</th>
                  <th scope="col">Date</th>
                </tr>
              </thead>
              <tbody>
                {leave.map((row) => (
                  <tr key={row.id}>
                    <td>{row.userId}</td>
                    <td>{row.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
