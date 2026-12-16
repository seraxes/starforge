'use client'

import React, { useActionState, useEffect, useState } from 'react'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'
import { AdminConfirmDialog } from '@/components/admin/AdminConfirmDialog'

import {
  activateInspectionTemplateAction,
  createInspectionItemAction,
  createInspectionTemplateAction,
  deactivateInspectionTemplateAction,
  deleteInspectionItemAction,
  deleteInspectionTemplateAction,
  updateInspectionItemAction,
  updateInspectionTemplateAction,
  type InspectionAdminActionState,
} from '../actions'
import type { InspectionItemResponse } from '../types'

const initial: InspectionAdminActionState = {}

type ItemRow = {
  id: string
  templateId: string
  sortOrder: number
  label: string
  response: InspectionItemResponse
  required: boolean
  updatedAt?: string
}

type TemplateRow = {
  id: string
  key: string
  label: string
  subjectKind: string
  enabled: boolean
  updatedAt?: string
  items: ItemRow[]
}

function Feedback({ state }: { state: InspectionAdminActionState }) {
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

function TemplateFields({
  row,
  pending,
}: {
  row?: TemplateRow
  pending: boolean
}) {
  const [label, setLabel] = useState(row?.label ?? '')
  const [key, setKey] = useState(row?.key ?? '')
  const [subjectKind, setSubjectKind] = useState(row?.subjectKind ?? '')
  const [enabled, setEnabled] = useState(row?.enabled ?? true)

  useEffect(() => {
    setLabel(row?.label ?? '')
    setKey(row?.key ?? '')
    setSubjectKind(row?.subjectKind ?? '')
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
        <span>Subject kind</span>
        <input
          name="subjectKind"
          value={subjectKind}
          onChange={(e) => setSubjectKind(e.target.value)}
          required
          disabled={pending}
          placeholder="Site-declared kind"
        />
        <p className="settings-hint">
          Free text the site stores. Adding a kind does not require a change in another pack.
        </p>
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

function ItemFields({
  row,
  pending,
  defaultOrder,
}: {
  row?: ItemRow
  pending: boolean
  defaultOrder?: number
}) {
  const [label, setLabel] = useState(row?.label ?? '')
  const [response, setResponse] = useState<InspectionItemResponse>(
    row?.response ?? 'pass_fail',
  )
  const [required, setRequired] = useState(row?.required ?? true)
  const [sortOrder, setSortOrder] = useState(
    String(row?.sortOrder ?? defaultOrder ?? 0),
  )

  useEffect(() => {
    setLabel(row?.label ?? '')
    setResponse(row?.response ?? 'pass_fail')
    setRequired(row?.required ?? true)
    setSortOrder(String(row?.sortOrder ?? defaultOrder ?? 0))
  }, [row, defaultOrder])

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
        <span>Order</span>
        <input
          name="sortOrder"
          type="number"
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value)}
          disabled={pending}
        />
      </div>
      <div className="settings-field">
        <span>Response</span>
        <select
          name="response"
          value={response}
          onChange={(e) => setResponse(e.target.value as InspectionItemResponse)}
          disabled={pending}
        >
          <option value="pass_fail">Pass / fail</option>
          <option value="measure">Measure</option>
          <option value="text">Text</option>
          <option value="photo">Photo</option>
        </select>
      </div>
      <div className="settings-field settings-flag">
        <label>
          <input
            type="checkbox"
            name="required"
            value="true"
            checked={required}
            onChange={(e) => setRequired(e.target.checked)}
            disabled={pending}
          />{' '}
          Required
        </label>
      </div>
    </>
  )
}

function ItemEditRow({ item }: { item: ItemRow }) {
  const [state, action, pending] = useActionState(updateInspectionItemAction, initial)
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteInspectionItemAction,
    initial,
  )
  const [confirmDelete, setConfirmDelete] = useState(false)
  useNotifySavedOnOk(state)
  useNotifySavedOnOk(deleteState)

  return (
    <div className="page-settings-panel" style={{ marginTop: '0.75rem' }}>
      <div className="page-settings-panel-body">
        <form action={action} key={`${item.id}:${item.updatedAt ?? item.label}`}>
          <input type="hidden" name="id" value={item.id} />
          <ItemFields row={item} pending={pending} />
          <div className="page-settings-actions">
            <button type="submit" className="gantry-toolbar-btn-save" disabled={pending}>
              {pending ? 'Saving…' : 'Save item'}
            </button>
            <button
              type="button"
              className="gantry-toolbar-btn gantry-toolbar-btn-muted"
              onClick={() => setConfirmDelete(true)}
              disabled={deletePending}
            >
              Delete item
            </button>
          </div>
          <Feedback state={state} />
          <Feedback state={deleteState} />
        </form>
        <AdminConfirmDialog
          open={confirmDelete}
          title="Delete item?"
          message="Remove this checklist item from the template."
          confirmLabel="Delete"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false)
            const fd = new FormData()
            fd.set('id', item.id)
            void deleteAction(fd)
          }}
        />
      </div>
    </div>
  )
}

function AddItemForm({ templateId, nextOrder }: { templateId: string; nextOrder: number }) {
  const [open, setOpen] = useState(false)
  const [state, action, pending] = useActionState(createInspectionItemAction, initial)
  useNotifySavedOnOk(state)

  return (
    <div className="outlines-create sf-events-add-panel" style={{ marginTop: '0.75rem' }}>
      <div className="page-settings-panel-body">
        <div className="sf-events-add-bar">
          <button
            type="button"
            className={
              open ? 'gantry-toolbar-btn gantry-toolbar-btn-muted' : 'gantry-toolbar-btn-save'
            }
            onClick={() => setOpen((v) => !v)}
          >
            {open ? 'Close' : 'Add item +'}
          </button>
        </div>
        {open ? (
          <form action={action} className="sf-events-add-bar">
            <input type="hidden" name="templateId" value={templateId} />
            <ItemFields pending={pending} defaultOrder={nextOrder} />
            <div className="page-settings-actions">
              <button type="submit" className="gantry-toolbar-btn-save" disabled={pending}>
                {pending ? 'Saving…' : 'Add item'}
              </button>
            </div>
            <Feedback state={state} />
          </form>
        ) : null}
      </div>
    </div>
  )
}

function TemplateEditCard({ row }: { row: TemplateRow }) {
  const [state, action, pending] = useActionState(updateInspectionTemplateAction, initial)
  const [deactivateState, deactivateAction, deactivatePending] = useActionState(
    deactivateInspectionTemplateAction,
    initial,
  )
  const [activateState, activateAction, activatePending] = useActionState(
    activateInspectionTemplateAction,
    initial,
  )
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteInspectionTemplateAction,
    initial,
  )
  const [confirmDelete, setConfirmDelete] = useState(false)
  useNotifySavedOnOk(state)
  useNotifySavedOnOk(deactivateState)
  useNotifySavedOnOk(activateState)
  useNotifySavedOnOk(deleteState)

  const nextOrder =
    row.items.reduce((max, item) => Math.max(max, item.sortOrder), -1) + 1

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
          <TemplateFields row={row} pending={pending} />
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
          title="Delete template?"
          message="Delete removes this template and its items when no run uses it. Otherwise deactivate instead."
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

        <h4 style={{ marginTop: '1rem' }}>Items</h4>
        {row.items.length === 0 ? (
          <p className="settings-hint">No items yet.</p>
        ) : (
          row.items.map((item) => <ItemEditRow key={item.id} item={item} />)
        )}
        <AddItemForm templateId={row.id} nextOrder={nextOrder} />
      </div>
    </div>
  )
}

export function TemplatesManager({ templates }: { templates: TemplateRow[] }) {
  const [open, setOpen] = useState(false)
  const [createState, createAction, createPending] = useActionState(
    createInspectionTemplateAction,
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
              <TemplateFields pending={createPending} />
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

      {templates.length === 0 ? (
        <div className="page-settings-panel">
          <div className="page-settings-panel-body">
            <p className="settings-hint">No templates yet.</p>
          </div>
        </div>
      ) : (
        templates.map((row) => <TemplateEditCard key={row.id} row={row} />)
      )}
    </div>
  )
}
