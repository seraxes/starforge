'use client'

import React, { useActionState, useState } from 'react'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

import {
  resolveChatReportAction,
  setMemberChatAccessAction,
  tombstoneReportedMessageAction,
  type ChatAdminActionState,
} from './actions'

export type ChatReportSnapshotView = {
  id: string
  seq: number
  senderId: string
  body: string
  deleted: boolean
}

export type ChatReportQueueRow = {
  id: string
  reporterId: string
  messageId: string
  reason: string
  status: 'open' | 'resolved'
  createdAt: string
  resolvedAt: string | null
  snapshot: ChatReportSnapshotView[]
  /** Sender of the reported message while the snapshot remains. */
  senderId: string
  senderChatDisabled: boolean
}

const initial: ChatAdminActionState = {}

function MemberChatAccessForm({
  userId,
  disabled,
}: {
  userId: string
  disabled: boolean
}) {
  const [state, formAction, pending] = useActionState(setMemberChatAccessAction, initial)
  const [access, setAccess] = useState<'enabled' | 'disabled'>(
    disabled ? 'disabled' : 'enabled',
  )
  useNotifySavedOnOk(state)

  return (
    <form action={formAction}>
      <input type="hidden" name="userId" value={userId} />
      {state.error ? <p className="admin-inline-error">{state.error}</p> : null}
      <div className="admin-control-row">
        <label className="settings-field">
          <span>
            Member chat · <code>{userId}</code>
          </span>
          <select
            name="chatAccess"
            value={access}
            onChange={(event) =>
              setAccess(event.target.value === 'disabled' ? 'disabled' : 'enabled')
            }
          >
            <option value="enabled">Enabled</option>
            <option value="disabled">Disabled</option>
          </select>
        </label>
        <button
          type="submit"
          className="gantry-toolbar-btn gantry-toolbar-btn-save"
          disabled={pending}
        >
          Save
        </button>
      </div>
    </form>
  )
}

function ReportRowForm({ row }: { row: ChatReportQueueRow }) {
  const [state, formAction, pending] = useActionState(resolveChatReportAction, initial)
  const [tombState, tombAction, tombPending] = useActionState(
    tombstoneReportedMessageAction,
    initial,
  )
  const [status, setStatus] = useState(row.status)
  useNotifySavedOnOk(state)
  useNotifySavedOnOk(tombState)

  return (
    <div className="page-settings-panel-body">
      <p>
        Reporter <code>{row.reporterId}</code>
        {' · '}
        message <code>{row.messageId}</code>
        {row.reason ? ` · ${row.reason}` : null}
      </p>
      <p className="layout-muted settings-hint">
        {new Date(row.createdAt).toLocaleString()}
        {row.resolvedAt ? ` · resolved ${new Date(row.resolvedAt).toLocaleString()}` : null}
      </p>
      {row.snapshot.length > 0 ? (
        <ol>
          {row.snapshot.map((item) => (
            <li key={`${row.id}-${item.id}`}>
              seq {item.seq}
              {item.senderId ? ` · ${item.senderId}` : null}
              {': '}
              {item.deleted ? 'This message was removed.' : item.body}
            </li>
          ))}
        </ol>
      ) : (
        <p className="layout-muted settings-hint">Snapshot deleted.</p>
      )}
      {state.error ? <p className="admin-inline-error">{state.error}</p> : null}
      {state.ok ? <p className="admin-inline-ok">Saved.</p> : null}
      {tombState.error ? <p className="admin-inline-error">{tombState.error}</p> : null}
      {tombState.ok ? <p className="admin-inline-ok">Message removed.</p> : null}
      <form action={formAction}>
        <input type="hidden" name="reportId" value={row.id} />
        <div className="admin-control-row">
          <label className="settings-field">
            <span>Status</span>
            <select
              name="status"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value === 'resolved' ? 'resolved' : 'open')
              }
            >
              <option value="open">Open</option>
              <option value="resolved">Resolved</option>
            </select>
          </label>
          <button
            type="submit"
            className="gantry-toolbar-btn gantry-toolbar-btn-save"
            disabled={pending}
          >
            Save
          </button>
        </div>
      </form>
      {row.status === 'open' ? (
        <form action={tombAction}>
          <input type="hidden" name="messageId" value={row.messageId} />
          <div className="page-settings-actions">
            <button
              type="submit"
              className="gantry-toolbar-btn"
              disabled={tombPending}
            >
              Remove reported message
            </button>
          </div>
        </form>
      ) : null}
      {row.senderId ? (
        <MemberChatAccessForm
          key={`${row.senderId}-${row.senderChatDisabled ? 'off' : 'on'}`}
          userId={row.senderId}
          disabled={row.senderChatDisabled}
        />
      ) : null}
    </div>
  )
}

/** Report queue for /admin/chat. Lists reports only. */
export function ChatReportsQueue({ rows }: { rows: ChatReportQueueRow[] }) {
  if (rows.length === 0) {
    return (
      <div className="admin-settings-mosaic">
        <div className="page-settings-panel">
          <div className="page-settings-panel-head">
            <h3>Reports</h3>
          </div>
          <div className="page-settings-panel-body">
            <p className="layout-muted settings-hint">No chat reports.</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="admin-settings-mosaic">
      {rows.map((row) => (
        <div key={row.id} className="page-settings-panel">
          <div className="page-settings-panel-head">
            <h3>
              {row.status === 'open' ? 'Open report' : 'Resolved report'}
              {row.reason ? ` · ${row.reason}` : null}
            </h3>
          </div>
          <ReportRowForm key={`${row.id}-${row.status}`} row={row} />
        </div>
      ))}
    </div>
  )
}
