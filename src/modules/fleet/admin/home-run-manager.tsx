'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

import {
  approveHomeRunClaimAction,
  createHomeRunClaimAction,
  denyHomeRunClaimAction,
  type FleetActionState,
} from '../actions'

const initial: FleetActionState = { ok: false }

function Feedback({
  state,
  okMessage,
}: {
  state: FleetActionState
  okMessage: string
}) {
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
        {okMessage}
      </p>
    )
  }
  return null
}

export function HomeRunManager({
  claims,
  shifts,
}: {
  claims: Array<{
    id: string
    shiftId: string
    tookUserId: string
    returnUserId: string
    returnDate: string
    leg1Km: number
    leg1FreeKm: number
    leg1Rate: number
    leg1Amount: number
    leg2Km: number
    leg2FreeKm: number
    leg2Rate: number
    leg2Amount: number
    status: string
  }>
  shifts: Array<{ id: string; date: string; driverUserId: string; status: string }>
}) {
  const router = useRouter()
  const [createState, createAction, createPending] = useActionState(
    createHomeRunClaimAction,
    initial,
  )
  const [approveState, approveAction, approvePending] = useActionState(
    approveHomeRunClaimAction,
    initial,
  )
  const [denyState, denyAction, denyPending] = useActionState(denyHomeRunClaimAction, initial)

  const [createOpen, setCreateOpen] = useState(false)
  const [formKey, setFormKey] = useState(0)
  const [shiftId, setShiftId] = useState('')

  useNotifySavedOnOk(createState)
  useNotifySavedOnOk(approveState)
  useNotifySavedOnOk(denyState)

  function resetCreate() {
    setCreateOpen(false)
    setFormKey((k) => k + 1)
    setShiftId('')
  }

  useEffect(() => {
    if (!createState.ok) return
    resetCreate()
    router.refresh()
  }, [createState.ok, router])

  useEffect(() => {
    if (approveState.ok || denyState.ok) {
      router.refresh()
    }
  }, [approveState.ok, denyState.ok, router])

  return (
    <div className="admin-settings-mosaic">
      <section
        className={`outlines-create sf-events-add-panel${createOpen ? ' is-open' : ''}`}
        aria-label="Add home-run claim"
      >
        <div className="sf-events-add-bar">
          <button
            type="button"
            className={`gantry-toolbar-btn${createOpen ? ' gantry-toolbar-btn-muted' : ' gantry-toolbar-btn-save'}`}
            aria-expanded={createOpen}
            aria-controls="sf-fleet-home-run-add-form"
            onClick={() => {
              if (createOpen) resetCreate()
              else setCreateOpen(true)
            }}
          >
            {createOpen ? 'Close' : 'Add +'}
          </button>
          {!createOpen ? (
            <p className="settings-hint sf-events-add-hint">
              One claim per priority shift. Figure stays on the claim until Ledger.
            </p>
          ) : null}
        </div>

        {createOpen ? (
          <form
            key={formKey}
            id="sf-fleet-home-run-add-form"
            action={createAction}
            className="sf-events-form-mosaic sf-events-add-form"
          >
            <label className="settings-field">
              <span>Shift</span>
              <select
                name="shiftId"
                required
                value={shiftId}
                disabled={createPending}
                onChange={(e) => setShiftId(e.target.value)}
              >
                <option value="" disabled>
                  Select priority shift
                </option>
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.date} — {s.driverUserId} ({s.status})
                  </option>
                ))}
              </select>
            </label>
            <label className="settings-field">
              <span>Took user id</span>
              <input name="tookUserId" required disabled={createPending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Return user id</span>
              <input name="returnUserId" required disabled={createPending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Return date</span>
              <input name="returnDate" type="date" required disabled={createPending} />
            </label>
            <label className="settings-field">
              <span>Leg 1 km</span>
              <input
                name="leg1Km"
                type="number"
                min={0}
                defaultValue={0}
                disabled={createPending}
              />
            </label>
            <label className="settings-field">
              <span>Leg 2 km</span>
              <input
                name="leg2Km"
                type="number"
                min={0}
                defaultValue={0}
                disabled={createPending}
              />
            </label>
            <div className="sf-events-form-actions page-settings-actions">
              <button
                type="button"
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                disabled={createPending}
                onClick={resetCreate}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="gantry-toolbar-btn gantry-toolbar-btn-save"
                disabled={createPending}
              >
                {createPending ? 'Saving…' : 'Save'}
              </button>
            </div>
            <Feedback state={createState} okMessage="Claim saved." />
          </form>
        ) : null}
      </section>

      {claims.length === 0 ? (
        <section className="outlines-create" aria-label="Home-run claims list">
          <h3>No home-run claims yet</h3>
          <p className="admin-empty">
            Use <strong>Add +</strong> to file a claim against a priority shift.
          </p>
        </section>
      ) : (
        <section className="outlines-create" aria-label="Home-run claims list">
          <h3>Claims</h3>
          <div className="outlines-table-wrap">
            <table className="outlines-table">
              <thead>
                <tr>
                  <th scope="col">Shift</th>
                  <th scope="col">Return</th>
                  <th scope="col">Leg 1</th>
                  <th scope="col">Leg 2</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {claims.map((row) => (
                  <tr key={row.id}>
                    <td>{row.shiftId}</td>
                    <td>
                      {row.returnDate}
                      <br />
                      <span className="settings-hint">
                        {row.tookUserId} → {row.returnUserId}
                      </span>
                    </td>
                    <td>
                      {row.leg1Km} km / free {row.leg1FreeKm} @ {row.leg1Rate} = {row.leg1Amount}
                    </td>
                    <td>
                      {row.leg2Km} km / free {row.leg2FreeKm} @ {row.leg2Rate} = {row.leg2Amount}
                    </td>
                    <td>{row.status}</td>
                    <td>
                      {row.status === 'pending' ? (
                        <div className="admin-inline-actions admin-control-row">
                          <form action={approveAction}>
                            <input type="hidden" name="claimId" value={row.id} />
                            <button
                              type="submit"
                              className="gantry-toolbar-btn gantry-toolbar-btn-save"
                              disabled={approvePending || denyPending}
                            >
                              Approve
                            </button>
                          </form>
                          <form action={denyAction}>
                            <input type="hidden" name="claimId" value={row.id} />
                            <button
                              type="submit"
                              className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                              disabled={approvePending || denyPending}
                            >
                              Deny
                            </button>
                          </form>
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Feedback state={approveState} okMessage="Claim approved." />
          <Feedback state={denyState} okMessage="Claim denied." />
        </section>
      )}
    </div>
  )
}
