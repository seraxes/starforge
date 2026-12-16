'use client'

import React, { useActionState, useEffect, useState } from 'react'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'
import { AdminConfirmDialog } from '@/components/admin/AdminConfirmDialog'

import {
  createResourceItemAction,
  deleteResourceItemAction,
  issueResourceItemAction,
  markResourceItemLostAction,
  returnResourceItemAction,
  transferResourceItemAction,
  updateResourceItemAction,
  type ResourcesAdminActionState,
} from '../actions'
import type { ResourceItemStatus } from '../types'

const initial: ResourcesAdminActionState = {}

type TypeOption = {
  id: string
  key: string
  label: string
  enabled: boolean
}

type ItemRow = {
  id: string
  typeId: string
  label: string
  note: string
  status: ResourceItemStatus
  holderKind: string
  holderId: string
  /** Latest issue movement media id when handover rendered one. */
  issueMediaId?: string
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

function typeLabel(types: TypeOption[], typeId: string): string {
  const match = types.find((row) => row.id === typeId)
  if (!match) return typeId || '—'
  return match.label || match.key
}

function statusLabel(status: ResourceItemStatus): string {
  switch (status) {
    case 'in_stock':
      return 'In stock'
    case 'assigned':
      return 'Assigned'
    case 'lost':
      return 'Lost'
    case 'retired':
      return 'Retired'
    default:
      return status
  }
}

function ItemCreateFields({
  types,
  pending,
}: {
  types: TypeOption[]
  pending: boolean
}) {
  const enabledTypes = types.filter((row) => row.enabled)
  const [typeId, setTypeId] = useState(enabledTypes[0]?.id ?? '')
  const [label, setLabel] = useState('')
  const [note, setNote] = useState('')

  return (
    <>
      <div className="settings-field">
        <span>Type</span>
        <select
          name="typeId"
          value={typeId}
          onChange={(e) => setTypeId(e.target.value)}
          required
          disabled={pending || enabledTypes.length === 0}
        >
          {enabledTypes.length === 0 ? (
            <option value="">No enabled types</option>
          ) : (
            enabledTypes.map((row) => (
              <option key={row.id} value={row.id}>
                {row.label || row.key}
              </option>
            ))
          )}
        </select>
      </div>
      <div className="settings-field">
        <span>Label</span>
        <input
          name="label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          required
          disabled={pending}
          placeholder="Scanner 14"
        />
      </div>
      <div className="settings-field">
        <span>Note</span>
        <input name="note" value={note} onChange={(e) => setNote(e.target.value)} disabled={pending} />
      </div>
    </>
  )
}

function ItemEditCard({ row, types }: { row: ItemRow; types: TypeOption[] }) {
  const [state, action, pending] = useActionState(updateResourceItemAction, initial)
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteResourceItemAction,
    initial,
  )
  const [issueState, issueAction, issuePending] = useActionState(
    issueResourceItemAction,
    initial,
  )
  const [returnState, returnAction, returnPending] = useActionState(
    returnResourceItemAction,
    initial,
  )
  const [transferState, transferAction, transferPending] = useActionState(
    transferResourceItemAction,
    initial,
  )
  const [lostState, lostAction, lostPending] = useActionState(
    markResourceItemLostAction,
    initial,
  )
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [label, setLabel] = useState(row.label)
  const [note, setNote] = useState(row.note)
  const [holderUserId, setHolderUserId] = useState('')
  const [toUserId, setToUserId] = useState('')
  useNotifySavedOnOk(state)
  useNotifySavedOnOk(deleteState)
  useNotifySavedOnOk(issueState)
  useNotifySavedOnOk(returnState)
  useNotifySavedOnOk(transferState)
  useNotifySavedOnOk(lostState)

  useEffect(() => {
    setLabel(row.label)
    setNote(row.note)
  }, [row])

  const canIssue = row.status === 'in_stock' && !row.holderKind && !row.holderId
  const canReturn = row.status === 'assigned' && row.holderKind === 'user' && Boolean(row.holderId)
  const canTransfer = canReturn
  const canLost = canReturn

  return (
    <div className="page-settings-panel">
      <div className="page-settings-panel-head">
        <h3>
          {row.label}{' '}
          <span className="settings-hint">({typeLabel(types, row.typeId)})</span>
        </h3>
      </div>
      <div className="page-settings-panel-body">
        <form action={action} key={`${row.id}:${row.updatedAt ?? row.status}`}>
          <input type="hidden" name="id" value={row.id} />
          <input type="hidden" name="status" value={row.status} />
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
            <span>Note</span>
            <input
              name="note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={pending}
            />
          </div>
          <p className="settings-hint">Status: {statusLabel(row.status)}</p>
          <p className="settings-hint">
            Holder:{' '}
            {row.holderKind && row.holderId
              ? `${row.holderKind} / ${row.holderId}`
              : 'none'}
          </p>
          {row.issueMediaId ? (
            <p className="settings-hint">Handover media: {row.issueMediaId}</p>
          ) : null}
          <div className="page-settings-actions">
            <button type="submit" className="gantry-toolbar-btn-save" disabled={pending}>
              {pending ? 'Saving…' : 'Save'}
            </button>
          </div>
          <Feedback state={state} />
        </form>

        {canIssue ? (
          <form action={issueAction} className="sf-events-add-bar" style={{ marginTop: '0.75rem' }}>
            <input type="hidden" name="id" value={row.id} />
            <div className="settings-field">
              <span>Issue to user id</span>
              <input
                name="holderUserId"
                value={holderUserId}
                onChange={(e) => setHolderUserId(e.target.value)}
                required
                disabled={issuePending}
                placeholder="user id"
              />
            </div>
            <div className="page-settings-actions">
              <button
                type="submit"
                className="gantry-toolbar-btn-save"
                disabled={issuePending}
              >
                {issuePending ? 'Issuing…' : 'Issue'}
              </button>
            </div>
            <Feedback state={issueState} />
          </form>
        ) : null}

        {canReturn ? (
          <form action={returnAction} style={{ marginTop: '0.75rem' }}>
            <input type="hidden" name="id" value={row.id} />
            <div className="page-settings-actions">
              <button
                type="submit"
                className="gantry-toolbar-btn"
                disabled={returnPending}
              >
                {returnPending ? 'Returning…' : 'Return'}
              </button>
            </div>
            <Feedback state={returnState} />
          </form>
        ) : null}

        {canTransfer ? (
          <form
            action={transferAction}
            className="sf-events-add-bar"
            style={{ marginTop: '0.75rem' }}
          >
            <input type="hidden" name="id" value={row.id} />
            <div className="settings-field">
              <span>Give to user id</span>
              <input
                name="toUserId"
                value={toUserId}
                onChange={(e) => setToUserId(e.target.value)}
                required
                disabled={transferPending}
                placeholder="user id"
              />
            </div>
            <div className="page-settings-actions">
              <button
                type="submit"
                className="gantry-toolbar-btn-save"
                disabled={transferPending}
              >
                {transferPending ? 'Transferring…' : 'Give to'}
              </button>
            </div>
            <Feedback state={transferState} />
          </form>
        ) : null}

        {canLost ? (
          <form action={lostAction} style={{ marginTop: '0.75rem' }}>
            <input type="hidden" name="id" value={row.id} />
            <div className="page-settings-actions">
              <button
                type="submit"
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                disabled={lostPending}
              >
                {lostPending ? 'Saving…' : 'Mark lost'}
              </button>
            </div>
            <Feedback state={lostState} />
          </form>
        ) : null}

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
          title="Delete item?"
          message="Delete removes this individual item."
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

export function ItemsManager({
  items,
  types,
}: {
  items: Array<ItemRow & { updatedAt?: string }>
  types: TypeOption[]
}) {
  const [open, setOpen] = useState(false)
  const [createState, createAction, createPending] = useActionState(
    createResourceItemAction,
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
              <ItemCreateFields types={types} pending={createPending} />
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

      {items.length === 0 ? (
        <div className="page-settings-panel">
          <div className="page-settings-panel-body">
            <p className="settings-hint">No items yet.</p>
          </div>
        </div>
      ) : (
        items.map((row) => <ItemEditCard key={row.id} row={row} types={types} />)
      )}
    </div>
  )
}
