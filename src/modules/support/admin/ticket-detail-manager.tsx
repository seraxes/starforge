'use client'

import React, { useActionState, useEffect } from 'react'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

import {
  supportAssignAction,
  supportNoteAction,
  supportReplyAction,
  supportStatusAction,
  type SupportStaffWriteState,
} from '../actions'
import type { SupportTicketStatus } from '../ticket-rules'

export type TicketDetailTicket = {
  id: string
  kindKey: string
  kindLabel: string
  title: string
  status: SupportTicketStatus
  statusLabel: string
  assigneeUserId: string
  requesterUserId: string
  subjectLabel: string
  resolutionNote: string
  dueAt: string | null
  resolvedAt: string | null
  createdAt: string
  overdue: boolean
}

export type TicketDetailEntry = {
  id: string
  type: string
  body: string
  mediaIds: string[]
  authorUserId: string
  createdAt: string
}

type Props = {
  ticket: TicketDetailTicket
  entries: TicketDetailEntry[]
  canEdit: boolean
  staffUserId: string
}

const STATUSES: SupportTicketStatus[] = [
  'new',
  'in_progress',
  'waiting',
  'done',
  'rejected',
]

function formatWhen(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString()
}

/** Staff ticket thread: assign, reply, note, status. */
export function TicketDetailManager({
  ticket,
  entries,
  canEdit,
  staffUserId,
}: Props) {
  const [replyState, replyAction, replyPending] = useActionState(
    supportReplyAction,
    {} as SupportStaffWriteState,
  )
  const [noteState, noteAction, notePending] = useActionState(
    supportNoteAction,
    {} as SupportStaffWriteState,
  )
  const [statusState, statusAction, statusPending] = useActionState(
    supportStatusAction,
    {} as SupportStaffWriteState,
  )
  const [assignState, assignAction, assignPending] = useActionState(
    supportAssignAction,
    {} as SupportStaffWriteState,
  )

  useNotifySavedOnOk(replyState)
  useNotifySavedOnOk(noteState)
  useNotifySavedOnOk(statusState)
  useNotifySavedOnOk(assignState)

  const [statusValue, setStatusValue] = React.useState(ticket.status)
  useEffect(() => {
    setStatusValue(ticket.status)
  }, [ticket.status])

  const [assigneeValue, setAssigneeValue] = React.useState(ticket.assigneeUserId)
  useEffect(() => {
    setAssigneeValue(ticket.assigneeUserId)
  }, [ticket.assigneeUserId])

  return (
    <div className="sf-support-ticket-detail admin-settings-mosaic">
      <div className="page-settings-panel">
        <div className="page-settings-panel-head">
          <h3>
            {ticket.kindLabel}: {ticket.title}
          </h3>
        </div>
        <div className="page-settings-panel-body">
          <p>
            Status: <strong>{ticket.statusLabel}</strong>
            {ticket.overdue ? (
              <span className="sf-support-overdue-chip"> Overdue</span>
            ) : null}
          </p>
          <p className="layout-muted settings-hint">
            Requester {ticket.requesterUserId}
            {ticket.subjectLabel ? ` · ${ticket.subjectLabel}` : ''}
            {` · Due ${formatWhen(ticket.dueAt)}`}
            {ticket.resolvedAt ? ` · Resolved ${formatWhen(ticket.resolvedAt)}` : ''}
          </p>
          {ticket.resolutionNote ? (
            <p>Resolution: {ticket.resolutionNote}</p>
          ) : null}
        </div>
      </div>

      <div className="page-settings-panel">
        <div className="page-settings-panel-head">
          <h3>Log</h3>
        </div>
        <div className="page-settings-panel-body">
          {entries.length === 0 ? (
            <p className="layout-muted settings-hint">No entries yet.</p>
          ) : (
            <ul className="sf-support-entry-list">
              {entries.map((entry) => (
                <li key={entry.id}>
                  <strong>{entry.type}</strong>
                  {entry.body ? ` — ${entry.body}` : ''}
                  <div className="layout-muted settings-hint">
                    {entry.authorUserId} · {formatWhen(entry.createdAt)}
                    {entry.mediaIds.length
                      ? ` · ${entry.mediaIds.length} attachment(s)`
                      : ''}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {canEdit ? (
        <>
          <div className="page-settings-panel">
            <div className="page-settings-panel-head">
              <h3>Assign</h3>
            </div>
            <div className="page-settings-panel-body">
              <form action={assignAction}>
                <input type="hidden" name="ticketId" value={ticket.id} />
                <label className="settings-field">
                  <span>Assignee user id</span>
                  <input
                    name="assigneeUserId"
                    value={assigneeValue}
                    onChange={(e) => setAssigneeValue(e.target.value)}
                    placeholder="Empty = unassigned"
                  />
                </label>
                <div className="page-settings-actions">
                  <button
                    type="button"
                    className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                    onClick={() => setAssigneeValue(staffUserId)}
                  >
                    Assign to me
                  </button>
                  <button
                    type="submit"
                    className="gantry-toolbar-btn gantry-toolbar-btn-save"
                    disabled={assignPending}
                  >
                    {assignPending ? 'Saving…' : 'Assign'}
                  </button>
                </div>
              </form>
              {assignState.error ? (
                <p className="admin-inline-error" role="alert">
                  {assignState.error}
                </p>
              ) : null}
            </div>
          </div>

          <div className="page-settings-panel">
            <div className="page-settings-panel-head">
              <h3>Status</h3>
            </div>
            <div className="page-settings-panel-body">
              <form action={statusAction}>
                <input type="hidden" name="ticketId" value={ticket.id} />
                <label className="settings-field">
                  <span>Status</span>
                  <select
                    name="status"
                    value={statusValue}
                    onChange={(e) =>
                      setStatusValue(e.target.value as SupportTicketStatus)
                    }
                  >
                    {STATUSES.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="settings-field">
                  <span>Reason / note (required for rejected)</span>
                  <textarea name="reason" rows={3} defaultValue="" />
                </label>
                <div className="page-settings-actions">
                  <button
                    type="submit"
                    className="gantry-toolbar-btn gantry-toolbar-btn-save"
                    disabled={statusPending}
                  >
                    {statusPending ? 'Saving…' : 'Update status'}
                  </button>
                </div>
              </form>
              {statusState.error ? (
                <p className="admin-inline-error" role="alert">
                  {statusState.error}
                </p>
              ) : null}
            </div>
          </div>

          <div className="page-settings-panel">
            <div className="page-settings-panel-head">
              <h3>Reply</h3>
            </div>
            <div className="page-settings-panel-body">
              <form action={replyAction}>
                <input type="hidden" name="ticketId" value={ticket.id} />
                <input type="hidden" name="mediaIdsJson" value="[]" />
                <label className="settings-field">
                  <span>Public reply</span>
                  <textarea name="body" rows={4} required />
                </label>
                <div className="page-settings-actions">
                  <button
                    type="submit"
                    className="gantry-toolbar-btn gantry-toolbar-btn-save"
                    disabled={replyPending}
                  >
                    {replyPending ? 'Sending…' : 'Post reply'}
                  </button>
                </div>
              </form>
              {replyState.error ? (
                <p className="admin-inline-error" role="alert">
                  {replyState.error}
                </p>
              ) : null}
            </div>
          </div>

          <div className="page-settings-panel">
            <div className="page-settings-panel-head">
              <h3>Internal note</h3>
            </div>
            <div className="page-settings-panel-body">
              <form action={noteAction}>
                <input type="hidden" name="ticketId" value={ticket.id} />
                <input type="hidden" name="mediaIdsJson" value="[]" />
                <label className="settings-field">
                  <span>Note (hidden from requester)</span>
                  <textarea name="body" rows={4} required />
                </label>
                <div className="page-settings-actions">
                  <button
                    type="submit"
                    className="gantry-toolbar-btn gantry-toolbar-btn-save"
                    disabled={notePending}
                  >
                    {notePending ? 'Saving…' : 'Save note'}
                  </button>
                </div>
              </form>
              {noteState.error ? (
                <p className="admin-inline-error" role="alert">
                  {noteState.error}
                </p>
              ) : null}
            </div>
          </div>
        </>
      ) : (
        <p className="layout-muted settings-hint">View only. Edit access is required to act.</p>
      )}
    </div>
  )
}
