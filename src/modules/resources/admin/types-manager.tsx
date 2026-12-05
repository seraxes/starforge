'use client'

import React, { useActionState, useEffect, useState } from 'react'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'
import { AdminConfirmDialog } from '@/components/admin/AdminConfirmDialog'

import {
  activateResourceTypeAction,
  createResourceTypeAction,
  deactivateResourceTypeAction,
  deleteResourceTypeAction,
  updateResourceTypeAction,
  type ResourcesAdminActionState,
} from '../actions'
import type { ResourceTracking } from '../types'

const initial: ResourcesAdminActionState = {}

type TypeRow = {
  id: string
  key: string
  label: string
  tracking: ResourceTracking
  enabled: boolean
  handoverDocumentRequired: boolean
  sizeOptions: string[]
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

function TypeFields({
  row,
  pending,
}: {
  row?: TypeRow
  pending: boolean
}) {
  const [label, setLabel] = useState(row?.label ?? '')
  const [key, setKey] = useState(row?.key ?? '')
  const [tracking, setTracking] = useState<ResourceTracking>(row?.tracking ?? 'individual')
  const [sizeOptions, setSizeOptions] = useState((row?.sizeOptions ?? []).join('\n'))
  const [handoverDocumentRequired, setHandoverDocumentRequired] = useState(
    row?.handoverDocumentRequired ?? false,
  )
  const [enabled, setEnabled] = useState(row?.enabled ?? true)

  useEffect(() => {
    setLabel(row?.label ?? '')
    setKey(row?.key ?? '')
    setTracking(row?.tracking ?? 'individual')
    setSizeOptions((row?.sizeOptions ?? []).join('\n'))
    setHandoverDocumentRequired(row?.handoverDocumentRequired ?? false)
    setEnabled(row?.enabled ?? true)
  }, [row])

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
          required={!row}
          disabled={pending || Boolean(row)}
          readOnly={Boolean(row)}
        />
      </div>
      <div className="settings-field">
        <span>Tracking</span>
        <select
          name="tracking"
          value={tracking}
          onChange={(e) => setTracking(e.target.value as ResourceTracking)}
          disabled={pending}
        >
          <option value="individual">Individual</option>
          <option value="counted">Counted</option>
        </select>
      </div>
      {tracking === 'counted' ? (
        <div className="settings-field">
          <span>Size options</span>
          <textarea
            name="sizeOptions"
            value={sizeOptions}
            onChange={(e) => setSizeOptions(e.target.value)}
            rows={3}
            disabled={pending}
            placeholder="One label per line"
          />
          <p className="settings-hint">One label per line. Individual types store none.</p>
        </div>
      ) : (
        <input type="hidden" name="sizeOptions" value="" />
      )}
      <div className="settings-field settings-flag">
        <label>
          <input
            type="checkbox"
            name="handoverDocumentRequired"
            value="true"
            checked={handoverDocumentRequired}
            onChange={(e) => setHandoverDocumentRequired(e.target.checked)}
            disabled={pending}
          />{' '}
          Handover document required
        </label>
      </div>
      <div className="settings-field settings-flag">
        <label>
          <input
            type="checkbox"
            name="enabled"
            value="true"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            disabled={pending}
          />{' '}
          Enabled
        </label>
      </div>
    </>
  )
}

function TypeEditCard({ row }: { row: TypeRow }) {
  const [state, action, pending] = useActionState(updateResourceTypeAction, initial)
  const [deactivateState, deactivateAction, deactivatePending] = useActionState(
    deactivateResourceTypeAction,
    initial,
  )
  const [activateState, activateAction, activatePending] = useActionState(
    activateResourceTypeAction,
    initial,
  )
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteResourceTypeAction,
    initial,
  )
  const [confirmDelete, setConfirmDelete] = useState(false)
  useNotifySavedOnOk(state)
  useNotifySavedOnOk(deactivateState)
  useNotifySavedOnOk(activateState)
  useNotifySavedOnOk(deleteState)

  return (
    <div className="page-settings-panel">
      <div className="page-settings-panel-head">
        <h3>
          {row.label || row.key}{' '}
          <span className="settings-hint">({row.key})</span>
          {!row.enabled ? <span className="settings-hint"> — deactivated</span> : null}
        </h3>
      </div>
      <div className="page-settings-panel-body">
        <form action={action} key={`${row.id}:${row.updatedAt ?? row.key}`}>
          <input type="hidden" name="id" value={row.id} />
          <TypeFields row={row} pending={pending} />
          <div className="page-settings-actions">
            <button type="submit" className="gantry-toolbar-btn-save" disabled={pending}>
              {pending ? 'Saving…' : 'Save'}
            </button>
          </div>
          <Feedback state={state} />
        </form>

        <div className="admin-inline-actions" style={{ marginTop: '0.75rem' }}>
          {row.enabled ? (
            <form action={deactivateAction}>
              <input type="hidden" name="id" value={row.id} />
              <button
                type="submit"
                className="gantry-toolbar-btn"
                disabled={deactivatePending}
              >
                Deactivate
              </button>
            </form>
          ) : (
            <form action={activateAction}>
              <input type="hidden" name="id" value={row.id} />
              <button type="submit" className="gantry-toolbar-btn" disabled={activatePending}>
                Activate
              </button>
            </form>
          )}
          <button
            type="button"
            className="gantry-toolbar-btn gantry-toolbar-btn-muted"
            onClick={() => setConfirmDelete(true)}
            disabled={deletePending}
          >
            Delete
          </button>
        </div>
        <Feedback state={deactivateState} />
        <Feedback state={activateState} />
        <Feedback state={deleteState} />

        <AdminConfirmDialog
          open={confirmDelete}
          title="Delete type?"
          message="Delete removes this type when no item uses it. Otherwise deactivate instead."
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

export function TypesManager({ types }: { types: Array<TypeRow & { updatedAt?: string }> }) {
  const [open, setOpen] = useState(false)
  const [createState, createAction, createPending] = useActionState(
    createResourceTypeAction,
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
              <TypeFields pending={createPending} />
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

      {types.length === 0 ? (
        <div className="page-settings-panel">
          <div className="page-settings-panel-body">
            <p className="settings-hint">No types yet.</p>
          </div>
        </div>
      ) : (
        types.map((row) => <TypeEditCard key={row.id} row={row} />)
      )}
    </div>
  )
}
