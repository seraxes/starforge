'use client'

import React, { useEffect, useMemo } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

import { connectRealtime } from '@/core/realtime/client'

import { isTicketOverdue } from '../entry-rules'
import type { SupportTicketStatus } from '../ticket-rules'
import { SUPPORT_INBOX_CHANNEL, SUPPORT_TICKET_OPENED_EVENT } from '../triggers'

export type InboxTicketRow = {
  id: string
  kindKey: string
  kindLabel: string
  title: string
  status: SupportTicketStatus
  statusLabel: string
  assigneeUserId: string
  requesterUserId: string
  subjectLabel: string
  priority: string
  dueAt: string | null
  createdAt: string
}

type KindOption = { key: string; label: string }

type Props = {
  tickets: InboxTicketRow[]
  kinds: KindOption[]
  staffUserId: string
  canEdit: boolean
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

/** Staff inbox filters + list. Overdue is a chip only. Live reload on support:inbox. */
export function InboxManager({ tickets, kinds, staffUserId, canEdit }: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const mine = searchParams.get('mine') === '1'
  const unassigned = searchParams.get('unassigned') === '1'
  const kind = (searchParams.get('kind') ?? '').trim()
  const status = (searchParams.get('status') ?? '').trim()
  const overdue = searchParams.get('overdue') === '1'

  const now = useMemo(() => new Date(), [])

  useEffect(() => {
    const handle = connectRealtime({
      channels: [SUPPORT_INBOX_CHANNEL],
      onEvent: (event) => {
        if (event.type === SUPPORT_TICKET_OPENED_EVENT) {
          router.refresh()
        }
      },
      onError: () => {
        // Realtime off, refused channel, or socket error: keep the loaded list.
      },
    })
    return () => {
      handle.close()
    }
  }, [router])

  function setFilter(next: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(next)) {
      if (value == null || value === '') params.delete(key)
      else params.set(key, value)
    }
    const qs = params.toString()
    router.push(qs ? `${pathname}?${qs}` : pathname)
  }

  return (
    <div className="sf-support-inbox admin-settings-mosaic">
      <section className="outlines-create" aria-label="Filter requests">
        <h3>Filter</h3>
        <div className="sf-events-filters">
          <label className="settings-field settings-flag">
            <input
              type="checkbox"
              checked={mine}
              onChange={(e) => setFilter({ mine: e.target.checked ? '1' : null })}
            />
            <span>Mine</span>
          </label>
          <label className="settings-field settings-flag">
            <input
              type="checkbox"
              checked={unassigned}
              onChange={(e) =>
                setFilter({ unassigned: e.target.checked ? '1' : null })
              }
            />
            <span>Unassigned</span>
          </label>
          <label className="settings-field settings-flag">
            <input
              type="checkbox"
              checked={overdue}
              onChange={(e) => setFilter({ overdue: e.target.checked ? '1' : null })}
            />
            <span>Overdue</span>
          </label>
          <label className="settings-field">
            <span>Kind</span>
            <select
              value={kind}
              onChange={(e) => setFilter({ kind: e.target.value || null })}
            >
              <option value="">All kinds</option>
              {kinds.map((row) => (
                <option key={row.key} value={row.key}>
                  {row.label}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>Status</span>
            <select
              value={status}
              onChange={(e) => setFilter({ status: e.target.value || null })}
            >
              <option value="">All statuses</option>
              {STATUSES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="outlines-create" aria-label="Inbox list">
        <h3>Requests</h3>
        {tickets.length === 0 ? (
          <p className="admin-empty settings-hint">No requests match these filters.</p>
        ) : (
          <div className="outlines-table-wrap">
            <table className="outlines-table">
              <thead>
                <tr>
                  <th scope="col">Kind</th>
                  <th scope="col">Title</th>
                  <th scope="col">Status</th>
                  <th scope="col">Assignee</th>
                  <th scope="col">Due</th>
                  <th scope="col">Opened</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {tickets.map((ticket) => {
                  const isOverdue = isTicketOverdue(
                    {
                      status: ticket.status,
                      dueAt: ticket.dueAt ? new Date(ticket.dueAt) : null,
                    },
                    now,
                  )
                  return (
                    <tr key={ticket.id}>
                      <td>{ticket.kindLabel}</td>
                      <td>
                        <div>{ticket.title}</div>
                        {ticket.subjectLabel ? (
                          <div className="layout-muted settings-hint">{ticket.subjectLabel}</div>
                        ) : null}
                      </td>
                      <td>
                        {ticket.statusLabel}
                        {isOverdue ? (
                          <span className="sf-support-overdue-chip" title="Overdue">
                            {' '}
                            Overdue
                            {ticket.dueAt ? ` · ${formatWhen(ticket.dueAt)}` : ''}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        {ticket.assigneeUserId
                          ? ticket.assigneeUserId === staffUserId
                            ? 'You'
                            : ticket.assigneeUserId
                          : '—'}
                      </td>
                      <td>{formatWhen(ticket.dueAt)}</td>
                      <td>{formatWhen(ticket.createdAt)}</td>
                      <td>
                        <Link
                          className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                          href={`/admin/support/${ticket.id}`}
                        >
                          {canEdit ? 'Open' : 'View'}
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
