'use client'

import React, { useActionState, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'

import {
  withdrawSupportWorkwearAction,
  type SupportOpenTicketActionState,
} from '../actions'
import { planMyRequestDueDisplay } from '../mail-rules'
import type { SupportMyRequestDetail, SupportOpenableKind } from '../types'
import { OpenRequestForm } from './open-request-form'

type Props = {
  tickets: SupportMyRequestDetail[]
  openableKinds: SupportOpenableKind[]
}

function formatOpenedAt(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString()
}

function formatDueAt(value: Date): string {
  return value.toLocaleString()
}

function WithdrawButton({ ticketId }: { ticketId: string }) {
  const router = useRouter()
  const [state, action, pending] = useActionState(
    withdrawSupportWorkwearAction,
    {} as SupportOpenTicketActionState,
  )
  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, router])
  return (
    <form action={action}>
      <input type="hidden" name="ticketId" value={ticketId} />
      <button type="submit" className="sf-public-btn" disabled={pending}>
        {pending ? 'Withdrawing…' : 'Withdraw'}
      </button>
      {state.error ? <p className="sf-form-error">{state.error}</p> : null}
      {state.ok ? <p className="sf-form-ok">{state.message ?? 'Withdrawn.'}</p> : null}
    </form>
  )
}

/** Driver-facing Requests list + open form. Reply/status entries only; notes hidden. */
export function MyRequestsView({ tickets, openableKinds }: Props) {
  const now = useMemo(() => new Date(), [])

  return (
    <div className="sf-support-requests-stack">
      <section className="sf-support-card" aria-labelledby="sf-support-open-heading">
        <div className="sf-support-card-head">
          <h2 id="sf-support-open-heading">Open a request</h2>
        </div>
        <div className="sf-support-card-body">
          <OpenRequestForm kinds={openableKinds} />
        </div>
      </section>

      <section className="sf-support-card" aria-labelledby="sf-support-list-heading">
        <div className="sf-support-card-head">
          <h2 id="sf-support-list-heading">My requests</h2>
        </div>
        <div className="sf-support-card-body">
          {tickets.length === 0 ? (
            <p className="sf-support-request-empty">You have no requests yet.</p>
          ) : (
            <ul className="sf-support-request-list">
              {tickets.map((ticket) => {
                const due = planMyRequestDueDisplay(ticket, now)
                return (
                  <li key={ticket.id} className="sf-support-request-row">
                    <div className="sf-support-request-kind">{ticket.kindLabel}</div>
                    <div className="sf-support-request-status">
                      {ticket.statusLabel}
                      {due.showOverdue ? (
                        <span className="sf-support-overdue-chip" title="Overdue">
                          Overdue
                        </span>
                      ) : null}
                    </div>
                    <div className="sf-support-request-title">{ticket.title}</div>
                    <div className="sf-support-request-opened">
                      {formatOpenedAt(ticket.createdAt)}
                      {due.showDue && due.dueAt
                        ? ` · Due ${formatDueAt(due.dueAt)}`
                        : ''}
                    </div>
                    {ticket.entries.length > 0 ? (
                      <ul className="sf-support-request-entries">
                        {ticket.entries.map((entry) => (
                          <li key={entry.id}>
                            <strong>{entry.type}</strong>
                            {entry.body ? `: ${entry.body}` : ''}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {ticket.canWithdraw ? <WithdrawButton ticketId={ticket.id} /> : null}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>
    </div>
  )
}
