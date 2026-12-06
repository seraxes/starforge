'use client'

import React, { useActionState, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

import {
  inviteOnboardingPersonAction,
  seedOnboardingEmailStartersAction,
  type OnboardingAdminActionState,
} from '../actions'

const initial: OnboardingAdminActionState = {}

type WorkerRow = {
  userId: string
  name: string
  email: string
  statusId: string
  statusKey: string
  statusName: string
  eventStack: Array<{ kind: string; eventDate: string; label: string }>
  latestNoteBody: string
  latestMailSubject: string
}

type StatusOpt = { id: string; key: string; name: string }
type EventTypeOpt = { key: string; label: string }
type TodoTagOpt = { id: string; label: string }

type Props = {
  workers: WorkerRow[]
  statuses: StatusOpt[]
  eventTypes: EventTypeOpt[]
  todoTags: TodoTagOpt[]
  statusFilter: string
  eventKindFilter: string
  eventDayFilter: string
  todoTagFilter: string
}

function Feedback({ state }: { state: OnboardingAdminActionState }) {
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

function InvitePanel() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [formKey, setFormKey] = useState(0)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [state, action, pending] = useActionState(inviteOnboardingPersonAction, initial)
  useNotifySavedOnOk(state)
  useEffect(() => {
    if (!state.ok) return
    setOpen(false)
    setFormKey((k) => k + 1)
    setName('')
    setEmail('')
    setPhone('')
    router.refresh()
  }, [state.ok, router])

  return (
    <section
      className={`outlines-create sf-events-add-panel${open ? ' is-open' : ''}`}
      aria-label="Invite person"
    >
      <div className="sf-events-add-bar">
        <button
          type="button"
          className={`gantry-toolbar-btn${open ? ' gantry-toolbar-btn-muted' : ' gantry-toolbar-btn-save'}`}
          aria-expanded={open}
          aria-controls="sf-onboarding-invite-form"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Close' : 'Invite +'}
        </button>
        {!open ? (
          <p className="settings-hint sf-events-add-hint">
            Invite creates a Core user in recruiting and sends set-password + application mail.
          </p>
        ) : null}
      </div>
      {open ? (
        <form
          key={formKey}
          id="sf-onboarding-invite-form"
          action={action}
          aria-label="Invite person"
          className="sf-events-form-mosaic sf-events-add-form"
        >
          <fieldset className="settings-fieldset sf-events-form-section sf-events-form-section-wide">
            <legend>Invite</legend>
            <label className="settings-field">
              <span>Name</span>
              <input
                type="text"
                name="name"
                value={name}
                required
                disabled={pending}
                autoComplete="off"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="settings-field">
              <span>Email</span>
              <input
                type="email"
                name="email"
                value={email}
                required
                disabled={pending}
                autoComplete="off"
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="settings-field">
              <span>Phone</span>
              <input
                type="text"
                name="phone"
                value={phone}
                disabled={pending}
                autoComplete="off"
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
          </fieldset>
          <div className="sf-events-form-actions page-settings-actions">
            <button
              type="button"
              className="gantry-toolbar-btn gantry-toolbar-btn-muted"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="gantry-toolbar-btn gantry-toolbar-btn-save"
              disabled={pending}
            >
              {pending ? 'Inviting…' : 'Invite'}
            </button>
          </div>
          <Feedback state={state} />
        </form>
      ) : null}
    </section>
  )
}

function SeedStartersButton() {
  const [state, action, pending] = useActionState(seedOnboardingEmailStartersAction, initial)
  useNotifySavedOnOk(state)
  return (
    <form action={action} className="admin-control-row">
      <button
        type="submit"
        className="gantry-toolbar-btn gantry-toolbar-btn-muted"
        disabled={pending}
      >
        {pending ? 'Seeding…' : 'Seed email starters'}
      </button>
      <Feedback state={state} />
    </form>
  )
}

function workersQuery(next: {
  statusId: string
  eventKind: string
  eventDay: string
  todoTagId: string
}): string {
  const qs = new URLSearchParams()
  if (next.statusId) qs.set('statusId', next.statusId)
  if (next.eventKind) qs.set('eventKind', next.eventKind)
  if (next.eventDay) qs.set('eventDay', next.eventDay)
  if (next.todoTagId) qs.set('todoTagId', next.todoTagId)
  const encoded = qs.toString()
  return encoded ? `?${encoded}` : ''
}

export function WorkersManager({
  workers,
  statuses,
  eventTypes,
  todoTags,
  statusFilter,
  eventKindFilter,
  eventDayFilter,
  todoTagFilter,
}: Props) {
  const router = useRouter()
  const [statusId, setStatusId] = useState(statusFilter)
  const [eventKind, setEventKind] = useState(eventKindFilter)
  const [eventDay, setEventDay] = useState(eventDayFilter)
  const [todoTagId, setTodoTagId] = useState(todoTagFilter)

  useEffect(() => {
    setStatusId(statusFilter)
  }, [statusFilter])
  useEffect(() => {
    setEventKind(eventKindFilter)
  }, [eventKindFilter])
  useEffect(() => {
    setEventDay(eventDayFilter)
  }, [eventDayFilter])
  useEffect(() => {
    setTodoTagId(todoTagFilter)
  }, [todoTagFilter])

  function pushFilters(next: {
    statusId: string
    eventKind: string
    eventDay: string
    todoTagId: string
  }) {
    router.push(`/admin/onboarding${workersQuery(next)}`)
  }

  return (
    <div className="sf-onboarding-workers admin-settings-mosaic">
      <InvitePanel />

      <section className="outlines-create" aria-label="Filter people">
        <h3>Filter</h3>
        <div className="admin-control-row">
          <label className="settings-field">
            <span className="sr-only">Filter by main step</span>
            <select
              value={statusId}
              aria-label="Filter by main step"
              onChange={(e) => {
                const next = {
                  statusId: e.target.value,
                  eventKind,
                  eventDay,
                  todoTagId,
                }
                setStatusId(next.statusId)
                pushFilters(next)
              }}
            >
              <option value="">All steps</option>
              {statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span className="sr-only">Filter by event type</span>
            <select
              value={eventKind}
              aria-label="Filter by event type"
              onChange={(e) => {
                const next = {
                  statusId,
                  eventKind: e.target.value,
                  eventDay,
                  todoTagId,
                }
                setEventKind(next.eventKind)
                pushFilters(next)
              }}
            >
              <option value="">All event types</option>
              {eventTypes.map((type) => (
                <option key={type.key} value={type.key}>
                  {type.label}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span className="sr-only">Filter by event day</span>
            <input
              type="date"
              value={eventDay}
              aria-label="Filter by event day"
              onChange={(e) => {
                const next = {
                  statusId,
                  eventKind,
                  eventDay: e.target.value,
                  todoTagId,
                }
                setEventDay(next.eventDay)
                pushFilters(next)
              }}
            />
          </label>
          <label className="settings-field">
            <span className="sr-only">Filter by to-do tag</span>
            <select
              value={todoTagId}
              aria-label="Filter by to-do tag"
              onChange={(e) => {
                const next = {
                  statusId,
                  eventKind,
                  eventDay,
                  todoTagId: e.target.value,
                }
                setTodoTagId(next.todoTagId)
                pushFilters(next)
              }}
            >
              <option value="">All to-do tags</option>
              {todoTags.map((tag) => (
                <option key={tag.id} value={tag.id}>
                  {tag.label}
                </option>
              ))}
            </select>
          </label>
          <SeedStartersButton />
        </div>
      </section>

      {workers.length === 0 ? (
        <section className="outlines-create" aria-label="People list">
          <h3>No people yet</h3>
          <p className="admin-empty">
            Use <strong>Invite +</strong> above to place someone in recruiting.
          </p>
        </section>
      ) : (
        <section className="outlines-create" aria-label="People list">
          <h3>People</h3>
          <div className="outlines-table-wrap">
            <table className="outlines-table">
              <thead>
                <tr>
                  <th scope="col">Person</th>
                  <th scope="col">Main step</th>
                  <th scope="col">Event stack</th>
                  <th scope="col">Notes</th>
                  <th scope="col">Log</th>
                </tr>
              </thead>
              <tbody>
                {workers.map((row) => (
                  <tr key={row.userId}>
                    <td>
                      <Link href={`/admin/onboarding/people/${encodeURIComponent(row.userId)}`}>
                        {row.name || row.email}
                      </Link>
                      <div className="settings-hint">{row.email}</div>
                    </td>
                    <td>{row.statusName || row.statusKey || '—'}</td>
                    <td>
                      {row.eventStack.length === 0 ? (
                        '—'
                      ) : (
                        <ul className="settings-hint">
                          {row.eventStack.map((event, index) => (
                            <li key={`${row.userId}-${event.kind}-${event.eventDate}-${index}`}>
                              {event.label || event.kind}
                              {event.eventDate ? ` · ${event.eventDate}` : ''}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td>{row.latestNoteBody || '—'}</td>
                    <td>{row.latestMailSubject || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
