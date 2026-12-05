'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

import { createVehicleAction, type FleetActionState } from '../actions'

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
        Vehicle saved.
      </p>
    )
  }
  return null
}

export function VehiclesManager({
  vehicles,
  stations,
}: {
  vehicles: Array<{
    id: string
    stationId: string
    plate: string
    make: string
    model: string
    status: string
    phoneLastFour: string
    fuelCardLastFour: string
    coordinatorUserId: string
  }>
  stations: Array<{ id: string; shortName: string; title: string }>
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(createVehicleAction, initial)
  const [createOpen, setCreateOpen] = useState(false)
  const [formKey, setFormKey] = useState(0)
  const [stationId, setStationId] = useState('')
  const [status, setStatus] = useState('available')
  const [accessKind, setAccessKind] = useState('priority')

  useNotifySavedOnOk(state)

  const stationLabel = (id: string) => {
    const s = stations.find((row) => row.id === id)
    return s ? `${s.shortName} — ${s.title}` : id
  }

  function resetCreate() {
    setCreateOpen(false)
    setFormKey((k) => k + 1)
    setStationId('')
    setStatus('available')
    setAccessKind('priority')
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
        aria-label="Add vehicle"
      >
        <div className="sf-events-add-bar">
          <button
            type="button"
            className={`gantry-toolbar-btn${createOpen ? ' gantry-toolbar-btn-muted' : ' gantry-toolbar-btn-save'}`}
            aria-expanded={createOpen}
            aria-controls="sf-fleet-vehicles-add-form"
            onClick={() => {
              if (createOpen) resetCreate()
              else setCreateOpen(true)
            }}
          >
            {createOpen ? 'Close' : 'Add +'}
          </button>
          {!createOpen ? (
            <p className="settings-hint sf-events-add-hint">
              Plate, station, status, and optional phone / fuel last-four fields.
            </p>
          ) : null}
        </div>

        {createOpen ? (
          <form
            key={formKey}
            id="sf-fleet-vehicles-add-form"
            action={action}
            className="sf-events-form-mosaic sf-events-add-form"
          >
            <label className="settings-field">
              <span>Station</span>
              <select
                name="stationId"
                required
                value={stationId}
                disabled={pending}
                onChange={(e) => setStationId(e.target.value)}
              >
                <option value="" disabled>
                  Select station
                </option>
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.shortName} — {s.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="settings-field">
              <span>Plate</span>
              <input name="plate" required disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Make</span>
              <input name="make" disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Model</span>
              <input name="model" disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>VIN</span>
              <input name="vin" disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Release date</span>
              <input name="releaseDate" placeholder="YYYY-MM-DD" disabled={pending} />
            </label>
            <label className="settings-field">
              <span>Status</span>
              <select
                name="status"
                value={status}
                disabled={pending}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="available">Available</option>
                <option value="service">Service</option>
                <option value="unavailable">Unavailable</option>
              </select>
            </label>
            <label className="settings-field">
              <span>Phone label</span>
              <input name="phoneLabel" disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Phone last four</span>
              <input name="phoneLastFour" maxLength={4} disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Fuel card label</span>
              <input name="fuelCardLabel" disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Fuel card last four</span>
              <input name="fuelCardLastFour" maxLength={4} disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Coordinator user id</span>
              <input name="coordinatorUserId" disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Registration media id</span>
              <input name="registrationMediaId" disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Insurance media id</span>
              <input name="insuranceMediaId" disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Notes</span>
              <input name="notes" disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Access user id</span>
              <input name="accessUserId" disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Access</span>
              <select
                name="accessKind"
                value={accessKind}
                disabled={pending}
                onChange={(e) => setAccessKind(e.target.value)}
              >
                <option value="priority">Priority</option>
                <option value="secondary">Secondary</option>
              </select>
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

      {vehicles.length === 0 ? (
        <section className="outlines-create" aria-label="Vehicles list">
          <h3>No vehicles yet</h3>
          <p className="admin-empty">
            Use <strong>Add +</strong> to create a fleet vehicle. Own vehicle is a separate
            singleton.
          </p>
        </section>
      ) : (
        <section className="outlines-create" aria-label="Vehicles list">
          <h3>Vehicles</h3>
          <div className="outlines-table-wrap">
            <table className="outlines-table">
              <thead>
                <tr>
                  <th scope="col">Plate</th>
                  <th scope="col">Station</th>
                  <th scope="col">Make / model</th>
                  <th scope="col">Status</th>
                  <th scope="col">Phone</th>
                  <th scope="col">Fuel</th>
                  <th scope="col">Coordinator</th>
                </tr>
              </thead>
              <tbody>
                {vehicles.map((row) => (
                  <tr key={row.id}>
                    <td>{row.plate}</td>
                    <td>{stationLabel(row.stationId)}</td>
                    <td>
                      {row.make} {row.model}
                    </td>
                    <td>{row.status}</td>
                    <td>{row.phoneLastFour || '—'}</td>
                    <td>{row.fuelCardLastFour || '—'}</td>
                    <td>{row.coordinatorUserId || '—'}</td>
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
