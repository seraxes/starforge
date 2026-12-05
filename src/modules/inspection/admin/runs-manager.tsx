'use client'

import React, { useActionState, useEffect, useState } from 'react'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

import {
  finishInspectionRunAction,
  startInspectionRunAction,
  type InspectionAdminActionState,
} from '../actions'
import type { InspectionItemResponse } from '../types'

const initial: InspectionAdminActionState = {}

type TemplateOption = {
  id: string
  key: string
  label: string
  subjectKind: string
  enabled: boolean
}

type ItemRow = {
  id: string
  label: string
  response: InspectionItemResponse
  required: boolean
  sortOrder: number
}

type OpenRunRow = {
  id: string
  templateKey: string
  templateId: string | null
  subjectKind: string
  subjectId: string
  subjectLabel: string
  startedAt: string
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

function StartRunPanel({ templates }: { templates: TemplateOption[] }) {
  const [state, action, pending] = useActionState(startInspectionRunAction, initial)
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '')
  const [subjectId, setSubjectId] = useState('')
  const [subjectLabel, setSubjectLabel] = useState('')
  useNotifySavedOnOk(state)

  useEffect(() => {
    if (!templateId && templates[0]?.id) setTemplateId(templates[0].id)
  }, [templateId, templates])

  if (templates.length === 0) {
    return (
      <div className="page-settings-panel">
        <div className="page-settings-panel-head">
          <h3>Start a run</h3>
        </div>
        <div className="page-settings-panel-body">
          <p className="settings-hint">
            No enabled templates. Activate a template before starting a run.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="page-settings-panel">
      <div className="page-settings-panel-head">
        <h3>Start a run</h3>
      </div>
      <div className="page-settings-panel-body">
        <form action={action}>
          <div className="settings-field">
            <span>Template</span>
            <select
              name="templateId"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
              disabled={pending}
              required
            >
              {templates.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.label || row.key} ({row.key})
                </option>
              ))}
            </select>
          </div>
          <div className="settings-field">
            <span>Subject id</span>
            <input
              name="subjectId"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              required
              disabled={pending}
            />
          </div>
          <div className="settings-field">
            <span>Subject label</span>
            <input
              name="subjectLabel"
              value={subjectLabel}
              onChange={(e) => setSubjectLabel(e.target.value)}
              required
              disabled={pending}
            />
            <p className="settings-hint">
              Copied onto the run at start. Later template edits do not change that snapshot.
            </p>
          </div>
          <div className="page-settings-actions">
            <button type="submit" className="gantry-toolbar-btn-save" disabled={pending}>
              {pending ? 'Starting…' : 'Start run'}
            </button>
          </div>
          <Feedback state={state} />
        </form>
      </div>
    </div>
  )
}

function FinishItemFields({
  item,
  pending,
}: {
  item: ItemRow
  pending: boolean
}) {
  const [value, setValue] = useState('')
  const [mediaIds, setMediaIds] = useState('')
  const [ticketId, setTicketId] = useState('')

  return (
    <div className="page-settings-panel" style={{ marginTop: '0.75rem' }}>
      <div className="page-settings-panel-body">
        <input type="hidden" name="itemId" value={item.id} />
        <p>
          <strong>{item.label || item.id}</strong>{' '}
          <span className="settings-hint">
            ({item.response}
            {item.required ? ', required' : ''})
          </span>
        </p>
        {item.response === 'pass_fail' ? (
          <div className="settings-field">
            <span>Result</span>
            <select
              name={`value_${item.id}`}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              disabled={pending}
              required={item.required}
            >
              <option value="">Choose…</option>
              <option value="pass">Pass</option>
              <option value="fail">Fail</option>
              <option value="na">N/A</option>
            </select>
          </div>
        ) : null}
        {item.response === 'measure' || item.response === 'text' ? (
          <div className="settings-field">
            <span>{item.response === 'measure' ? 'Measure' : 'Text'}</span>
            <input
              name={`value_${item.id}`}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              disabled={pending}
              required={item.required}
            />
          </div>
        ) : null}
        {item.response === 'photo' ? (
          <div className="settings-field">
            <span>Media ids</span>
            <input
              name={`mediaIds_${item.id}`}
              value={mediaIds}
              onChange={(e) => setMediaIds(e.target.value)}
              disabled={pending}
              required={item.required}
              placeholder="Existing Media ids, comma-separated"
            />
            <p className="settings-hint">
              Paste Media ids the caller already has. Inspection does not upload a file.
            </p>
          </div>
        ) : (
          <input type="hidden" name={`mediaIds_${item.id}`} value={mediaIds} />
        )}
        <div className="settings-field">
          <span>Ticket id (optional)</span>
          <input
            name={`ticketId_${item.id}`}
            value={ticketId}
            onChange={(e) => setTicketId(e.target.value)}
            disabled={pending}
            placeholder="Plain text id from the caller"
          />
          <p className="settings-hint">
            Stored as text only. Inspection does not open the ticket.
          </p>
        </div>
      </div>
    </div>
  )
}

function OpenRunCard({ run }: { run: OpenRunRow }) {
  const [state, action, pending] = useActionState(finishInspectionRunAction, initial)
  useNotifySavedOnOk(state)

  return (
    <div className="page-settings-panel">
      <div className="page-settings-panel-head">
        <h3>
          Open run — {run.subjectLabel || run.subjectId}{' '}
          <span className="settings-hint">({run.templateKey})</span>
        </h3>
      </div>
      <div className="page-settings-panel-body">
        <p className="settings-hint">
          Subject {run.subjectKind}:{run.subjectId}. Started {run.startedAt}. Label snapshot stays
          as saved at start.
        </p>
        <form action={action}>
          <input type="hidden" name="runId" value={run.id} />
          {run.items.length === 0 ? (
            <p className="settings-hint">This template has no items.</p>
          ) : (
            run.items.map((item) => (
              <FinishItemFields key={item.id} item={item} pending={pending} />
            ))
          )}
          <div className="page-settings-actions">
            <button type="submit" className="gantry-toolbar-btn-save" disabled={pending}>
              {pending ? 'Finishing…' : 'Finish run'}
            </button>
          </div>
          <Feedback state={state} />
        </form>
      </div>
    </div>
  )
}

export function RunsManager({
  templatesForNewRuns,
  openRuns,
}: {
  templatesForNewRuns: TemplateOption[]
  openRuns: OpenRunRow[]
}) {
  return (
    <div className="admin-settings-mosaic" style={{ marginBottom: '1.5rem' }}>
      <StartRunPanel templates={templatesForNewRuns} />
      {openRuns.length === 0 ? (
        <div className="page-settings-panel">
          <div className="page-settings-panel-head">
            <h3>Open runs</h3>
          </div>
          <div className="page-settings-panel-body">
            <p className="settings-hint">No open runs.</p>
          </div>
        </div>
      ) : (
        openRuns.map((run) => <OpenRunCard key={run.id} run={run} />)
      )}
    </div>
  )
}
