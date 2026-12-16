'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import {
  supportDelayDeskStatusAction,
  type SupportDelayDeskActionState,
} from '../actions'
import {
  DELAY_DESK_TABS,
  type DelayDeskTab,
} from '../delay-desk'

export type DelayCard = {
  id: string
  kindKey: string
  status: string
  statusLabel: string
  title: string
  subjectLabel: string
  createdAt: string
}

export type DelayLogEntry = {
  id: string
  ticketId: string
  type: string
  body: string
  createdAt: string
}

export type DelayCounts = {
  submitted: number
  forwarded: number
  accepted: number
  rejected: number
  all: number
}

type Props = {
  tab: DelayDeskTab
  page: number
  logPage: number
  pageSize: number
  revision: number
  counts: DelayCounts
  cards: DelayCard[]
  log: DelayLogEntry[]
  canEdit: boolean
}

const TAB_LABELS: Record<DelayDeskTab, string> = {
  submitted: 'Submitted',
  forwarded: 'Forwarded',
  accepted: 'Accepted',
  rejected: 'Rejected',
  all: 'All',
}

function formatWhen(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString()
}

function tabHref(tab: DelayDeskTab, page = 1, logPage = 1): string {
  const params = new URLSearchParams()
  params.set('tab', tab)
  params.set('page', String(page))
  params.set('logPage', String(logPage))
  return `/admin/support/delay?${params.toString()}`
}

/** Delay desk: kind delay_report, in-place status writes. */
export function DelayDeskManager({
  tab,
  page,
  logPage,
  pageSize,
  revision: initialRevision,
  counts: initialCounts,
  cards: initialCards,
  log: initialLog,
  canEdit,
}: Props) {
  const router = useRouter()
  const [revision, setRevision] = useState(initialRevision)
  const [counts, setCounts] = useState(initialCounts)
  const [cards, setCards] = useState(initialCards)
  const [log, setLog] = useState(initialLog)
  const [confirmation, setConfirmation] = useState('')

  useEffect(() => {
    setRevision(initialRevision)
    setCounts(initialCounts)
    setCards(initialCards)
    setLog(initialLog)
  }, [initialRevision, initialCounts, initialCards, initialLog])

  const [state, action, pending] = useActionState(
    supportDelayDeskStatusAction,
    {} as SupportDelayDeskActionState,
  )

  useEffect(() => {
    if (!state.ok) return
    if (state.confirmation) setConfirmation(state.confirmation)
    if (state.counts) setCounts(state.counts)
    if (typeof state.revision === 'number') setRevision(state.revision)
    if (state.log) setLog(state.log)
    if (state.leftTab) {
      if (state.cards) {
        const nextCards = state.cards
        setCards((prev) =>
          nextCards.map((card) => ({
            ...card,
            statusLabel: prev.find((row) => row.id === card.id)?.statusLabel ?? card.status,
          })),
        )
      }
      if (state.deskUrl) {
        router.replace(state.deskUrl)
      }
    } else if (state.replacedCard) {
      setCards((prev) =>
        prev.map((card) =>
          card.id === state.replacedCard!.id
            ? {
                ...card,
                status: state.replacedCard!.status,
                title: state.replacedCard!.title,
                subjectLabel: state.replacedCard!.subjectLabel,
                createdAt: state.replacedCard!.createdAt,
              }
            : card,
        ),
      )
      if (state.deskUrl) {
        window.history.replaceState(null, '', state.deskUrl)
      }
    } else if (state.cards) {
      const nextCards = state.cards
      setCards((prev) =>
        nextCards.map((card) => ({
          ...card,
          statusLabel: prev.find((row) => row.id === card.id)?.statusLabel ?? card.status,
        })),
      )
    }
  }, [state, router])

  return (
    <div className="sf-support-delay-desk">
      <nav className="gantry-layouts-nav" aria-label="Delay desk tabs">
        <div className="gantry-layouts-nav-tabs">
          {DELAY_DESK_TABS.map((key) => (
            <a
              key={key}
              href={tabHref(key, 1, logPage)}
              className={
                key === tab
                  ? 'gantry-layouts-nav-tab is-active'
                  : 'gantry-layouts-nav-tab'
              }
            >
              {TAB_LABELS[key]} ({counts[key]})
            </a>
          ))}
        </div>
      </nav>

      {confirmation ? (
        <p className="admin-inline-ok" role="status">
          {confirmation}
        </p>
      ) : null}
      {state.error ? (
        <p className="admin-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}

      <div className="admin-settings-mosaic">
        <div className="page-settings-panel">
          <div className="page-settings-panel-head">
            <h3>Reports</h3>
          </div>
          <div className="page-settings-panel-body">
            {cards.length === 0 ? (
              <p className="layout-muted settings-hint">No reports on this tab.</p>
            ) : (
              <div className="admin-settings-mosaic">
                {cards.map((card) => (
                  <div key={card.id} className="page-settings-panel">
                    <div className="page-settings-panel-body">
                      <div>
                        <strong>{card.title}</strong>
                        {card.subjectLabel ? ` · ${card.subjectLabel}` : ''}
                      </div>
                      <p className="layout-muted settings-hint">
                        {card.statusLabel || card.status} · {formatWhen(card.createdAt)}
                      </p>
                      {canEdit ? (
                        <div className="page-settings-actions admin-control-row">
                          {tab === 'submitted' ? (
                            <form action={action}>
                              <input type="hidden" name="ticketId" value={card.id} />
                              <input type="hidden" name="status" value="in_progress" />
                              <input type="hidden" name="tab" value={tab} />
                              <input type="hidden" name="page" value={String(page)} />
                              <input type="hidden" name="logPage" value={String(logPage)} />
                              <input type="hidden" name="pageSize" value={String(pageSize)} />
                              <input type="hidden" name="revision" value={String(revision)} />
                              <button
                                type="submit"
                                className="gantry-toolbar-btn gantry-toolbar-btn-save"
                                disabled={pending}
                              >
                                Forward
                              </button>
                            </form>
                          ) : null}
                          {tab === 'forwarded' || tab === 'all' ? (
                            <>
                              <form action={action}>
                                <input type="hidden" name="ticketId" value={card.id} />
                                <input type="hidden" name="status" value="done" />
                                <input type="hidden" name="tab" value={tab} />
                                <input type="hidden" name="page" value={String(page)} />
                                <input type="hidden" name="logPage" value={String(logPage)} />
                                <input type="hidden" name="pageSize" value={String(pageSize)} />
                                <input type="hidden" name="revision" value={String(revision)} />
                                <button
                                  type="submit"
                                  className="gantry-toolbar-btn gantry-toolbar-btn-save"
                                  disabled={pending}
                                >
                                  Accept
                                </button>
                              </form>
                              <form action={action}>
                                <input type="hidden" name="ticketId" value={card.id} />
                                <input type="hidden" name="status" value="rejected" />
                                <input type="hidden" name="reason" value="Rejected" />
                                <input type="hidden" name="tab" value={tab} />
                                <input type="hidden" name="page" value={String(page)} />
                                <input type="hidden" name="logPage" value={String(logPage)} />
                                <input type="hidden" name="pageSize" value={String(pageSize)} />
                                <input type="hidden" name="revision" value={String(revision)} />
                                <button
                                  type="submit"
                                  className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                                  disabled={pending}
                                >
                                  Reject
                                </button>
                              </form>
                            </>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="admin-control-row">
              <a
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                href={tabHref(tab, Math.max(1, page - 1), logPage)}
              >
                Prev
              </a>
              <span className="settings-hint">Page {page}</span>
              <a
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                href={tabHref(tab, page + 1, logPage)}
              >
                Next
              </a>
            </div>
          </div>
        </div>

        <div className="page-settings-panel">
          <div className="page-settings-panel-head">
            <h3>Open log</h3>
          </div>
          <div className="page-settings-panel-body">
            {log.length === 0 ? (
              <p className="layout-muted settings-hint">Log is empty.</p>
            ) : (
              <ul className="sf-support-entry-list">
                {log.map((entry) => (
                  <li key={entry.id}>
                    <strong>{entry.type}</strong>
                    {entry.body ? ` — ${entry.body}` : ''}
                    <div className="layout-muted settings-hint">
                      {entry.ticketId} · {formatWhen(entry.createdAt)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="admin-control-row">
              <a
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                href={tabHref(tab, page, Math.max(1, logPage - 1))}
              >
                Prev
              </a>
              <span className="settings-hint">Log page {logPage}</span>
              <a
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                href={tabHref(tab, page, logPage + 1)}
              >
                Next
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
