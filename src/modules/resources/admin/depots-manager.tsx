'use client'

import React, { useActionState, useEffect, useState } from 'react'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'
import { AdminConfirmDialog } from '@/components/admin/AdminConfirmDialog'

import {
  createResourceDepotAction,
  deleteResourceDepotAction,
  updateResourceDepotAction,
  type ResourcesAdminActionState,
} from '../actions'

const initial: ResourcesAdminActionState = {}

type DepotRow = {
  id: string
  key: string
  label: string
  updatedAt?: string
}

function Feedback({ state }: { state: ResourcesAdminActionState }) {
  if (state.error) {
    return (
      <p className="admin-inline-error" role="alert">
        {state.error}
      </p>
    )
  }
  if (state.ok && state.message) {
    return (
      <p className="admin-inline-ok" role="status">
        {state.message}
      </p>
    )
  }
  return null
}

function DepotCreateFields({ pending }: { pending: boolean }) {
  const [label, setLabel] = useState('')
  const [key, setKey] = useState('')

  return (
    <>
      <div className="settings-field">
        <span>Label</span>
        <input
          name="label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          required
          disabled={pending}
        />
      </div>
      <div className="settings-field">
        <span>Key</span>
        <input
          name="key"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          disabled={pending}
          placeholder="Optional — derived from label when empty"
        />
      </div>
    </>
  )
}

function DepotEditCard({ row }: { row: DepotRow }) {
  const [state, action, pending] = useActionState(updateResourceDepotAction, initial)
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteResourceDepotAction,
    initial,
  )
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [label, setLabel] = useState(row.label)
  useNotifySavedOnOk(state)
  useNotifySavedOnOk(deleteState)

  useEffect(() => {
    setLabel(row.label)
  }, [row])

  return (
    <div className="page-settings-panel">
      <div className="page-settings-panel-head">
        <h3>
          {row.label || row.key}{' '}
          <span className="settings-hint">({row.key})</span>
        </h3>
      </div>
      <div className="page-settings-panel-body">
        <form action={action} key={`${row.id}:${row.updatedAt ?? row.key}`}>
          <input type="hidden" name="id" value={row.id} />
          <div className="settings-field">
            <span>Label</span>
            <input
              name="label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              required
              disabled={pending}
            />
          </div>
          <p className="settings-hint">Key stays {row.key}. Fleet stations replace this list when Fleet is on.</p>
          <div className="page-settings-actions">
            <button type="submit" className="gantry-toolbar-btn-save" disabled={pending}>
              {pending ? 'Saving…' : 'Save'}
            </button>
          </div>
          <Feedback state={state} />
        </form>

        <div className="admin-inline-actions" style={{ marginTop: '0.75rem' }}>
          <button
            type="button"
            className="gantry-toolbar-btn gantry-toolbar-btn-muted"
            onClick={() => setConfirmDelete(true)}
            disabled={deletePending}
          >
            Delete
          </button>
        </div>
        <Feedback state={deleteState} />

        <AdminConfirmDialog
          open={confirmDelete}
          title="Delete depot key?"
          message="Delete removes this depot key from the Resources catalog."
          confirmLabel="Delete"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false)
            const fd = new FormData()
            fd.set('id', row.id)
            void deleteAction(fd)
          }}
        />
      </div>
    </div>
  )
}

export function DepotsManager({
  depots,
}: {
  depots: Array<DepotRow & { updatedAt?: string }>
}) {
  const [open, setOpen] = useState(false)
  const [createState, createAction, createPending] = useActionState(
    createResourceDepotAction,
    initial,
  )
  useNotifySavedOnOk(createState)

  return (
    <div className="admin-settings-mosaic">
      <div className="page-settings-panel outlines-create sf-events-add-panel">
        <div className="page-settings-panel-body">
          <div className="sf-events-add-bar">
            <button
              type="button"
              className={
                open ? 'gantry-toolbar-btn gantry-toolbar-btn-muted' : 'gantry-toolbar-btn-save'
              }
              onClick={() => setOpen((v) => !v)}
            >
              {open ? 'Close' : 'Add +'}
            </button>
          </div>
          {open ? (
            <form action={createAction} className="sf-events-add-bar">
              <DepotCreateFields pending={createPending} />
              <div className="page-settings-actions">
                <button
                  type="submit"
                  className="gantry-toolbar-btn-save"
                  disabled={createPending}
                >
                  {createPending ? 'Saving…' : 'Add +'}
                </button>
              </div>
              <Feedback state={createState} />
            </form>
          ) : null}
        </div>
      </div>

      {depots.length === 0 ? (
        <div className="page-settings-panel">
          <div className="page-settings-panel-body">
            <p className="settings-hint">No depot keys yet.</p>
          </div>
        </div>
      ) : (
        depots.map((row) => <DepotEditCard key={row.id} row={row} />)
      )}
    </div>
  )
}
