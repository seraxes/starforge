'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

import { createHolidayAction, type FleetActionState } from '../actions'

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
        Holiday saved.
      </p>
    )
  }
  return null
}

export function HolidaysManager({
  holidays,
}: {
  holidays: Array<{
    id: string
    kind: string
    month: number
    day: number
    onceDate: string
    easterOffset: number
    label: string
  }>
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(createHolidayAction, initial)
  const [createOpen, setCreateOpen] = useState(false)
  const [formKey, setFormKey] = useState(0)
  const [kind, setKind] = useState('annual')

  useNotifySavedOnOk(state)

  function resetCreate() {
    setCreateOpen(false)
    setFormKey((k) => k + 1)
    setKind('annual')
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
        aria-label="Add holiday"
      >
        <div className="sf-events-add-bar">
          <button
            type="button"
            className={`gantry-toolbar-btn${createOpen ? ' gantry-toolbar-btn-muted' : ' gantry-toolbar-btn-save'}`}
            aria-expanded={createOpen}
            aria-controls="sf-fleet-holidays-add-form"
            onClick={() => {
              if (createOpen) resetCreate()
              else setCreateOpen(true)
            }}
          >
            {createOpen ? 'Close' : 'Add +'}
          </button>
          {!createOpen ? (
            <p className="settings-hint sf-events-add-hint">
              Annual, once, or Easter-offset holiday. Create is never refused for coverage.
            </p>
          ) : null}
        </div>

        {createOpen ? (
          <form
            key={formKey}
            id="sf-fleet-holidays-add-form"
            action={action}
            className="sf-events-form-mosaic sf-events-add-form"
          >
            <label className="settings-field">
              <span>Kind</span>
              <select
                name="kind"
                value={kind}
                disabled={pending}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="annual">Annual</option>
                <option value="once">Once</option>
                <option value="easter">Easter offset</option>
              </select>
            </label>
            {kind === 'annual' ? (
              <>
                <label className="settings-field">
                  <span>Month</span>
                  <input name="month" type="number" min={1} max={12} required disabled={pending} />
                </label>
                <label className="settings-field">
                  <span>Day</span>
                  <input name="day" type="number" min={1} max={31} required disabled={pending} />
                </label>
              </>
            ) : null}
            {kind === 'once' ? (
              <label className="settings-field">
                <span>Date</span>
                <input name="onceDate" type="date" required disabled={pending} />
              </label>
            ) : null}
            {kind === 'easter' ? (
              <label className="settings-field">
                <span>Offset from Easter Sunday</span>
                <input name="easterOffset" type="number" required disabled={pending} />
              </label>
            ) : null}
            <label className="settings-field">
              <span>Label</span>
              <input name="label" disabled={pending} autoComplete="off" />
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

      {holidays.length === 0 ? (
        <section className="outlines-create" aria-label="Holidays list">
          <h3>No holidays yet</h3>
          <p className="admin-empty">
            Use <strong>Add +</strong> to define a holiday.
          </p>
        </section>
      ) : (
        <section className="outlines-create" aria-label="Holidays list">
          <h3>Holidays</h3>
          <div className="outlines-table-wrap">
            <table className="outlines-table">
              <thead>
                <tr>
                  <th scope="col">Kind</th>
                  <th scope="col">Detail</th>
                  <th scope="col">Label</th>
                </tr>
              </thead>
              <tbody>
                {holidays.map((row) => (
                  <tr key={row.id}>
                    <td>{row.kind}</td>
                    <td>
                      {row.kind === 'annual'
                        ? `${row.month}/${row.day}`
                        : row.kind === 'once'
                          ? row.onceDate
                          : `Easter ${row.easterOffset >= 0 ? '+' : ''}${row.easterOffset}`}
                    </td>
                    <td>{row.label || '—'}</td>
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
