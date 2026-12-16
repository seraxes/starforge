'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

import {
  createRentalAction,
  createRentalCompanyAction,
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

export function RentalsManager({
  companies,
  rentals,
  vehicles,
}: {
  companies: Array<{ id: string; name: string; published: boolean }>
  rentals: Array<{
    id: string
    vehicleId: string
    companyId: string
    date: string
    label: string
    note: string
  }>
  vehicles: Array<{ id: string; plate: string }>
}) {
  const router = useRouter()
  const [companyState, companyAction, companyPending] = useActionState(
    createRentalCompanyAction,
    initial,
  )
  const [rentalState, rentalAction, rentalPending] = useActionState(createRentalAction, initial)

  const [companyOpen, setCompanyOpen] = useState(false)
  const [companyFormKey, setCompanyFormKey] = useState(0)
  const [rentalOpen, setRentalOpen] = useState(false)
  const [rentalFormKey, setRentalFormKey] = useState(0)
  const [vehicleId, setVehicleId] = useState('')
  const [companyId, setCompanyId] = useState('')

  useNotifySavedOnOk(companyState)
  useNotifySavedOnOk(rentalState)

  const companyName = (id: string) => companies.find((c) => c.id === id)?.name ?? id
  const plate = (id: string) => vehicles.find((v) => v.id === id)?.plate ?? id

  function resetCompany() {
    setCompanyOpen(false)
    setCompanyFormKey((k) => k + 1)
  }

  function resetRental() {
    setRentalOpen(false)
    setRentalFormKey((k) => k + 1)
    setVehicleId('')
    setCompanyId('')
  }

  useEffect(() => {
    if (!companyState.ok) return
    resetCompany()
    router.refresh()
  }, [companyState.ok, router])

  useEffect(() => {
    if (!rentalState.ok) return
    resetRental()
    router.refresh()
  }, [rentalState.ok, router])

  return (
    <div className="admin-settings-mosaic">
      <section
        className={`outlines-create sf-events-add-panel${companyOpen ? ' is-open' : ''}`}
        aria-label="Add rental company"
      >
        <div className="sf-events-add-bar">
          <button
            type="button"
            className={`gantry-toolbar-btn${companyOpen ? ' gantry-toolbar-btn-muted' : ' gantry-toolbar-btn-save'}`}
            aria-expanded={companyOpen}
            aria-controls="sf-fleet-rental-company-add-form"
            onClick={() => {
              if (companyOpen) resetCompany()
              else setCompanyOpen(true)
            }}
          >
            {companyOpen ? 'Close' : 'Add +'}
          </button>
          {!companyOpen ? (
            <p className="settings-hint sf-events-add-hint">
              Rental company catalog used when marking a vehicle day as rented.
            </p>
          ) : null}
        </div>

        {companyOpen ? (
          <form
            key={companyFormKey}
            id="sf-fleet-rental-company-add-form"
            action={companyAction}
            className="sf-events-form-mosaic sf-events-add-form"
          >
            <label className="settings-field">
              <span>Company name</span>
              <input name="name" required disabled={companyPending} autoComplete="off" />
            </label>
            <label className="settings-field settings-flag">
              <input type="checkbox" name="published" value="true" disabled={companyPending} />
              <span>Published</span>
            </label>
            <div className="sf-events-form-actions page-settings-actions">
              <button
                type="button"
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                disabled={companyPending}
                onClick={resetCompany}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="gantry-toolbar-btn gantry-toolbar-btn-save"
                disabled={companyPending}
              >
                {companyPending ? 'Saving…' : 'Save'}
              </button>
            </div>
            <Feedback state={companyState} okMessage="Company saved." />
          </form>
        ) : null}
      </section>

      <section
        className={`outlines-create sf-events-add-panel${rentalOpen ? ' is-open' : ''}`}
        aria-label="Add rental"
      >
        <div className="sf-events-add-bar">
          <button
            type="button"
            className={`gantry-toolbar-btn${rentalOpen ? ' gantry-toolbar-btn-muted' : ' gantry-toolbar-btn-save'}`}
            aria-expanded={rentalOpen}
            aria-controls="sf-fleet-rental-add-form"
            onClick={() => {
              if (rentalOpen) resetRental()
              else setRentalOpen(true)
            }}
          >
            {rentalOpen ? 'Close' : 'Add +'}
          </button>
          {!rentalOpen ? (
            <p className="settings-hint sf-events-add-hint">
              Vehicle + company + date. That cell is unbookable for occupying shifts.
            </p>
          ) : null}
        </div>

        {rentalOpen ? (
          <form
            key={rentalFormKey}
            id="sf-fleet-rental-add-form"
            action={rentalAction}
            className="sf-events-form-mosaic sf-events-add-form"
          >
            <label className="settings-field">
              <span>Vehicle</span>
              <select
                name="vehicleId"
                required
                value={vehicleId}
                disabled={rentalPending}
                onChange={(e) => setVehicleId(e.target.value)}
              >
                <option value="" disabled>
                  Select vehicle
                </option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.plate || v.id}
                  </option>
                ))}
              </select>
            </label>
            <label className="settings-field">
              <span>Company</span>
              <select
                name="companyId"
                required
                value={companyId}
                disabled={rentalPending}
                onChange={(e) => setCompanyId(e.target.value)}
              >
                <option value="" disabled>
                  Select company
                </option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="settings-field">
              <span>Date</span>
              <input name="date" type="date" required disabled={rentalPending} />
            </label>
            <label className="settings-field">
              <span>Label</span>
              <input name="label" disabled={rentalPending} autoComplete="off" />
            </label>
            <label className="settings-field">
              <span>Note</span>
              <input name="note" disabled={rentalPending} autoComplete="off" />
            </label>
            <div className="sf-events-form-actions page-settings-actions">
              <button
                type="button"
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                disabled={rentalPending}
                onClick={resetRental}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="gantry-toolbar-btn gantry-toolbar-btn-save"
                disabled={rentalPending}
              >
                {rentalPending ? 'Saving…' : 'Save'}
              </button>
            </div>
            <Feedback state={rentalState} okMessage="Rental saved." />
          </form>
        ) : null}
      </section>

      {companies.length === 0 ? (
        <section className="outlines-create" aria-label="Companies list">
          <h3>No companies yet</h3>
          <p className="admin-empty">
            Use <strong>Add +</strong> above to create a rental company.
          </p>
        </section>
      ) : (
        <section className="outlines-create" aria-label="Companies list">
          <h3>Companies</h3>
          <div className="outlines-table-wrap">
            <table className="outlines-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Published</th>
                </tr>
              </thead>
              <tbody>
                {companies.map((row) => (
                  <tr key={row.id}>
                    <td>{row.name}</td>
                    <td>{row.published ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {rentals.length === 0 ? (
        <section className="outlines-create" aria-label="Rentals list">
          <h3>No rentals yet</h3>
          <p className="admin-empty">
            Use the second <strong>Add +</strong> to mark a vehicle day as rented.
          </p>
        </section>
      ) : (
        <section className="outlines-create" aria-label="Rentals list">
          <h3>Rentals</h3>
          <div className="outlines-table-wrap">
            <table className="outlines-table">
              <thead>
                <tr>
                  <th scope="col">Vehicle</th>
                  <th scope="col">Company</th>
                  <th scope="col">Date</th>
                  <th scope="col">Label</th>
                  <th scope="col">Note</th>
                </tr>
              </thead>
              <tbody>
                {rentals.map((row) => (
                  <tr key={row.id}>
                    <td>{plate(row.vehicleId)}</td>
                    <td>{companyName(row.companyId)}</td>
                    <td>{row.date}</td>
                    <td>{row.label || '—'}</td>
                    <td>{row.note || '—'}</td>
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
