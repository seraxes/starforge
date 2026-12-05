'use client'

import React from 'react'

export function ShiftsManager({
  shifts,
  shiftTypes,
}: {
  shifts: Array<{
    id: string
    date: string
    vehicleId: string
    stationId: string
    driverUserId: string
    shiftTypeKey: string
    status: string
    access: string
    requestedStart: string
  }>
  shiftTypes: Array<{
    key: string
    label: string
    managerOnly: boolean
    enabled: boolean
  }>
}) {
  return (
    <div className="admin-settings-mosaic">
      {shiftTypes.length === 0 ? (
        <section className="outlines-create" aria-label="Shift types">
          <h3>No shift types seeded yet</h3>
          <p className="admin-empty">Shift types appear here after the Fleet seed runs.</p>
        </section>
      ) : (
        <section className="outlines-create" aria-label="Shift types">
          <h3>Shift types</h3>
          <div className="outlines-table-wrap">
            <table className="outlines-table">
              <thead>
                <tr>
                  <th scope="col">Key</th>
                  <th scope="col">Label</th>
                  <th scope="col">Manager-only</th>
                  <th scope="col">Enabled</th>
                </tr>
              </thead>
              <tbody>
                {shiftTypes.map((row) => (
                  <tr key={row.key}>
                    <td>{row.key}</td>
                    <td>{row.label}</td>
                    <td>{row.managerOnly ? 'Yes' : 'No'}</td>
                    <td>{row.enabled ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="outlines-create" aria-label="Shifts list">
        <h3>Shifts</h3>
        <p className="settings-hint">
          No dispatcher grid in this slice. Book / approve / cancel / reassign run through the
          Fleet door.
        </p>
        {shifts.length === 0 ? (
          <p className="admin-empty">No shifts yet.</p>
        ) : (
          <div className="outlines-table-wrap">
            <table className="outlines-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Start</th>
                  <th scope="col">Type</th>
                  <th scope="col">Vehicle</th>
                  <th scope="col">Driver</th>
                  <th scope="col">Access</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {shifts.map((row) => (
                  <tr key={row.id}>
                    <td>{row.date}</td>
                    <td>{row.requestedStart}</td>
                    <td>{row.shiftTypeKey}</td>
                    <td>{row.vehicleId || '(own)'}</td>
                    <td>{row.driverUserId}</td>
                    <td>{row.access}</td>
                    <td>{row.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
