'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'
import { AdminConfirmDialog } from '@/components/admin/AdminConfirmDialog'

import {
  activateSupportKindAction,
  createSupportKindAction,
  deactivateSupportKindAction,
  deleteSupportKindAction,
  updateSupportKindAction,
  type SupportAdminActionState,
} from '../actions'
import type { SupportKindRecord } from '../types'
import { FormDefinitionEditLink } from './form-definition-edit-dialog'

const initial: SupportAdminActionState = {}

type FormOption = { id: string; label: string }

type KindRow = {
  id: string
  key: string
  label: string
  enabled: boolean
  formDefinitionId: string
  whoMayOpen: SupportKindRecord['whoMayOpen']
  dueHours: number
  statusLabels: SupportKindRecord['statusLabels']
  templateReceivedId: string
  templateAnsweredId: string
  templateClosedId: string
  sortOrder: number
  updatedAt?: string
}

function Feedback({ state }: { state: SupportAdminActionState }) {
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

function withCurrentOption(options: FormOption[], currentId: string): FormOption[] {
  const id = currentId.trim()
  if (!id) return options
  if (options.some((opt) => opt.id === id)) return options
  return [...options, { id, label: `${id} (missing)` }]
}

function KindFields({
  row,
  formOptions,
  pending,
}: {
  row?: KindRow
  formOptions: FormOption[]
  pending: boolean
}) {
  const [label, setLabel] = useState(row?.label ?? '')
  const [key, setKey] = useState(row?.key ?? '')
  const [whoMayOpen, setWhoMayOpen] = useState(row?.whoMayOpen ?? 'both')
  const [dueHours, setDueHours] = useState(String(row?.dueHours ?? 24))
  const [formDefinitionId, setFormDefinitionId] = useState(row?.formDefinitionId ?? '')
  const [statusNew, setStatusNew] = useState(row?.statusLabels.new ?? 'New')
  const [statusInProgress, setStatusInProgress] = useState(
    row?.statusLabels.in_progress ?? 'In progress',
  )
  const [statusWaiting, setStatusWaiting] = useState(row?.statusLabels.waiting ?? 'Waiting')
  const [statusDone, setStatusDone] = useState(row?.statusLabels.done ?? 'Done')
  const [statusRejected, setStatusRejected] = useState(
    row?.statusLabels.rejected ?? 'Rejected',
  )
  const [templateReceivedId, setTemplateReceivedId] = useState(row?.templateReceivedId ?? '')
  const [templateAnsweredId, setTemplateAnsweredId] = useState(row?.templateAnsweredId ?? '')
  const [templateClosedId, setTemplateClosedId] = useState(row?.templateClosedId ?? '')
  const [sortOrder, setSortOrder] = useState(String(row?.sortOrder ?? 0))
  const [enabled, setEnabled] = useState(row?.enabled ?? true)
  const formChoices = withCurrentOption(formOptions, formDefinitionId)

  useEffect(() => {
    setLabel(row?.label ?? '')
    setKey(row?.key ?? '')
    setWhoMayOpen(row?.whoMayOpen ?? 'both')
    setDueHours(String(row?.dueHours ?? 24))
    setFormDefinitionId(row?.formDefinitionId ?? '')
    setStatusNew(row?.statusLabels.new ?? 'New')
    setStatusInProgress(row?.statusLabels.in_progress ?? 'In progress')
    setStatusWaiting(row?.statusLabels.waiting ?? 'Waiting')
    setStatusDone(row?.statusLabels.done ?? 'Done')
    setStatusRejected(row?.statusLabels.rejected ?? 'Rejected')
    setTemplateReceivedId(row?.templateReceivedId ?? '')
    setTemplateAnsweredId(row?.templateAnsweredId ?? '')
    setTemplateClosedId(row?.templateClosedId ?? '')
    setSortOrder(String(row?.sortOrder ?? 0))
    setEnabled(row?.enabled ?? true)
  }, [row])

  return (
    <>
      <label className="settings-field">
        <span>Label</span>
        <input
          name="label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          required
          disabled={pending}
        />
      </label>
      <label className="settings-field">
        <span>Key</span>
        <input
          name="key"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          required={!row}
          disabled={pending || Boolean(row)}
          readOnly={Boolean(row)}
        />
      </label>
      <label className="settings-field">
        <span>Who may open</span>
        <select
          name="whoMayOpen"
          value={whoMayOpen}
          onChange={(e) =>
            setWhoMayOpen(e.target.value as SupportKindRecord['whoMayOpen'])
          }
          disabled={pending}
        >
          <option value="driver">Driver</option>
          <option value="staff">Staff</option>
          <option value="both">Both</option>
        </select>
      </label>
      <label className="settings-field">
        <span>Due hours</span>
        <input
          name="dueHours"
          type="number"
          min={0}
          value={dueHours}
          onChange={(e) => setDueHours(e.target.value)}
          disabled={pending}
        />
      </label>
      <label className="settings-field">
        <span>Forms definition</span>
        <div className="admin-control-row">
          <select
            name="formDefinitionId"
            value={formDefinitionId}
            onChange={(e) => setFormDefinitionId(e.target.value)}
            disabled={pending}
          >
            <option value="">— none —</option>
            {formChoices.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <FormDefinitionEditLink formId={formDefinitionId} />
        </div>
      </label>
      <label className="settings-field">
        <span>Status: new</span>
        <input
          name="statusLabelNew"
          value={statusNew}
          onChange={(e) => setStatusNew(e.target.value)}
          disabled={pending}
        />
      </label>
      <label className="settings-field">
        <span>Status: in progress</span>
        <input
          name="statusLabelInProgress"
          value={statusInProgress}
          onChange={(e) => setStatusInProgress(e.target.value)}
          disabled={pending}
        />
      </label>
      <label className="settings-field">
        <span>Status: waiting</span>
        <input
          name="statusLabelWaiting"
          value={statusWaiting}
          onChange={(e) => setStatusWaiting(e.target.value)}
          disabled={pending}
        />
      </label>
      <label className="settings-field">
        <span>Status: done</span>
        <input
          name="statusLabelDone"
          value={statusDone}
          onChange={(e) => setStatusDone(e.target.value)}
          disabled={pending}
        />
      </label>
      <label className="settings-field">
        <span>Status: rejected</span>
        <input
          name="statusLabelRejected"
          value={statusRejected}
          onChange={(e) => setStatusRejected(e.target.value)}
          disabled={pending}
        />
      </label>
      <label className="settings-field">
        <span>Template: received</span>
        <input
          name="templateReceivedId"
          value={templateReceivedId}
          onChange={(e) => setTemplateReceivedId(e.target.value)}
          disabled={pending}
        />
      </label>
      <label className="settings-field">
        <span>Template: answered</span>
        <input
          name="templateAnsweredId"
          value={templateAnsweredId}
          onChange={(e) => setTemplateAnsweredId(e.target.value)}
          disabled={pending}
        />
      </label>
      <label className="settings-field">
        <span>Template: closed</span>
        <input
          name="templateClosedId"
          value={templateClosedId}
          onChange={(e) => setTemplateClosedId(e.target.value)}
          disabled={pending}
        />
      </label>
      <label className="settings-field">
        <span>Order</span>
        <input
          name="sortOrder"
          type="number"
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value)}
          disabled={pending}
        />
      </label>
      <label className="settings-field settings-flag">
        <input
          type="checkbox"
          name="enabled"
          value="true"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          disabled={pending}
        />
        <span>Enabled</span>
      </label>
    </>
  )
}

function KindEditCard({
  row,
  formOptions,
}: {
  row: KindRow
  formOptions: FormOption[]
}) {
  const [state, action, pending] = useActionState(updateSupportKindAction, initial)
  const [deactivateState, deactivateAction, deactivatePending] = useActionState(
    deactivateSupportKindAction,
    initial,
  )
  const [activateState, activateAction, activatePending] = useActionState(
    activateSupportKindAction,
    initial,
  )
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteSupportKindAction,
    initial,
  )
  const [confirmDelete, setConfirmDelete] = useState(false)
  useNotifySavedOnOk(state)
  useNotifySavedOnOk(deactivateState)
  useNotifySavedOnOk(activateState)
  useNotifySavedOnOk(deleteState)

  const formId = `sf-support-kind-edit-${row.id}`
  const busy = pending || deactivatePending || activatePending || deletePending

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
        <form
          id={formId}
          action={action}
          key={`${row.id}:${row.updatedAt ?? row.sortOrder}`}
          className="sf-events-form-mosaic"
        >
          <input type="hidden" name="id" value={row.id} />
          <KindFields row={row} formOptions={formOptions} pending={busy} />
        </form>

        <div className="sf-events-form-actions page-settings-actions">
          {row.enabled ? (
            <form action={deactivateAction}>
              <input type="hidden" name="id" value={row.id} />
              <button
                type="submit"
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                disabled={busy}
              >
                Deactivate
              </button>
            </form>
          ) : (
            <form action={activateAction}>
              <input type="hidden" name="id" value={row.id} />
              <button
                type="submit"
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                disabled={busy}
              >
                Activate
              </button>
            </form>
          )}
          <button
            type="button"
            className="gantry-toolbar-btn gantry-toolbar-btn-muted"
            onClick={() => setConfirmDelete(true)}
            disabled={busy}
          >
            Delete
          </button>
          <button
            type="submit"
            form={formId}
            className="gantry-toolbar-btn gantry-toolbar-btn-save"
            disabled={busy}
          >
            {pending ? 'Saving…' : 'Save'}
          </button>
        </div>
        <Feedback state={state} />
        <Feedback state={deactivateState} />
        <Feedback state={activateState} />
        <Feedback state={deleteState} />

        <AdminConfirmDialog
          open={confirmDelete}
          title="Delete kind?"
          message="Delete removes this kind when no ticket uses it. Until tickets exist, delete always removes the row."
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

export function KindsManager({
  kinds,
  formOptions,
}: {
  kinds: Array<KindRow & { updatedAt?: string }>
  formOptions: FormOption[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [formKey, setFormKey] = useState(0)
  const [createState, createAction, createPending] = useActionState(
    createSupportKindAction,
    initial,
  )
  useNotifySavedOnOk(createState)

  function resetCreate() {
    setOpen(false)
    setFormKey((k) => k + 1)
  }

  useEffect(() => {
    if (!createState.ok) return
    resetCreate()
    router.refresh()
  }, [createState.ok, router])

  useEffect(() => {
    if (createState.error) setOpen(true)
  }, [createState.error])

  return (
    <div className="admin-settings-mosaic">
      <section
        className={`outlines-create sf-events-add-panel${open ? ' is-open' : ''}`}
        aria-label="Add kind"
      >
        <div className="sf-events-add-bar">
          <button
            type="button"
            className={`gantry-toolbar-btn${open ? ' gantry-toolbar-btn-muted' : ' gantry-toolbar-btn-save'}`}
            aria-expanded={open}
            aria-controls="sf-support-kinds-add-form"
            onClick={() => {
              if (open) resetCreate()
              else setOpen(true)
            }}
          >
            {open ? 'Close' : 'Add +'}
          </button>
          {!open ? (
            <p className="settings-hint sf-events-add-hint">
              Add a ticket kind — Forms definition, due hours, and status labels.
            </p>
          ) : null}
        </div>
        {open ? (
          <form
            key={formKey}
            id="sf-support-kinds-add-form"
            action={createAction}
            className="sf-events-form-mosaic sf-events-add-form"
          >
            <KindFields formOptions={formOptions} pending={createPending} />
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
            <Feedback state={createState} />
          </form>
        ) : null}
      </section>

      {kinds.length === 0 ? (
        <div className="page-settings-panel">
          <div className="page-settings-panel-body">
            <p className="settings-hint">No kinds yet. Seed runs when this page loads.</p>
          </div>
        </div>
      ) : (
        kinds.map((row) => (
          <KindEditCard key={row.id} row={row} formOptions={formOptions} />
        ))
      )}
    </div>
  )
}
