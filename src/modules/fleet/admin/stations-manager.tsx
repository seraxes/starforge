'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

import { createStationAction, type FleetActionState } from '../actions'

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
        Station saved.
      </p>
    )
  }
  return null
}

export function StationsManager({
  stations,
}: {
  stations: Array<{
    id: string
    shortName: string
    title: string
    address: string
    published: boolean
    sortOrder: number
    contacts: Array<{ role: string; name: string; phone: string; email: string }>
  }>
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(createStationAction, initial)
  const [createOpen, setCreateOpen] = useState(false)
  const [formKey, setFormKey] = useState(0)
  const [contactRole, setContactRole] = useState('dispatcher')

  useNotifySavedOnOk(state)

  function resetCreate() {
    setCreateOpen(false)
    setFormKey((k) => k + 1)
    setContactRole('dispatcher')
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
        aria-label="Add station"
      >
        <div className="sf-events-add-bar">
          <button
            type="button"
            className={`gantry-toolbar-btn${createOpen ? ' gantry-toolbar-btn-muted' : ' gantry-toolbar-btn-save'}`}
            aria-expanded={createOpen}
            aria-controls="sf-fleet-stations-add-form"
            onClick={() => {
              if (createOpen) resetCreate()
              else setCreateOpen(true)
            }}
          >
            {createOpen ? 'Close' : 'Add +'}
          </button>
          {!createOpen ? (
            <p className="settings-hint sf-events-add-hint">
              Depot short name, title, address, and optional dispatcher or supervisor contact.
            </p>
          ) : null}
        </div>

        {createOpen ? (
          <form
            key={formKey}
            id="sf-fleet-stations-add-form"
            action={action}
            className="sf-events-form-mosaic sf-events-add-form"
          >
            <label className="settings-field">
              <span>Short name</span>
              <input name="shortName" required disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Title</span>
              <input name="title" required disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Address</span>
              <input name="address" disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field settings-flag">
              <input type="checkbox" name="published" value="true" disabled={pending} />
              <span>Published</span>
            </label>
            <label className="settings-field">
              <span>Order</span>
              <input name="sortOrder" type="number" defaultValue={0} disabled={pending} />
            </label>
            <label className="settings-field">
              <span>Contact role</span>
              <select
                name="contactRole"
                value={contactRole}
                disabled={pending}
                onChange={(e) => setContactRole(e.target.value)}
              >
                <option value="dispatcher">Dispatcher</option>
                <option value="supervisor">Supervisor</option>
              </select>
            </label>
            <label className="settings-field">
              <span>Contact name</span>
              <input name="contactName" disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Contact phone</span>
              <input name="contactPhone" disabled={pending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Contact email</span>
              <input name="contactEmail" type="email" disabled={pending} autoComplete="off" />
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

      {stations.length === 0 ? (
        <section className="outlines-create" aria-label="Stations list">
          <h3>No stations yet</h3>
          <p className="admin-empty">
            Use <strong>Add +</strong> to create a depot.
          </p>
        </section>
      ) : (
        <section className="outlines-create" aria-label="Stations list">
          <h3>Stations</h3>
          <div className="outlines-table-wrap">
            <table className="outlines-table">
              <thead>
                <tr>
                  <th scope="col">Short</th>
                  <th scope="col">Title</th>
                  <th scope="col">Address</th>
                  <th scope="col">Published</th>
                  <th scope="col">Order</th>
                  <th scope="col">Contacts</th>
                </tr>
              </thead>
              <tbody>
                {stations.map((row) => (
                  <tr key={row.id}>
                    <td>{row.shortName}</td>
                    <td>{row.title}</td>
                    <td>{row.address || '—'}</td>
                    <td>{row.published ? 'Yes' : 'No'}</td>
                    <td>{row.sortOrder}</td>
                    <td>
                      {row.contacts
                        .map((c) => `${c.role}: ${c.name || c.email || c.phone}`)
                        .join('; ') || '—'}
                    </td>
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
