'use client'

import React, { useActionState, useEffect, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

import {
  addPublicEventRegistrationAction,
  checkInPublicEventRegistrationAction,
  searchPublicEventRegistrantsAction,
  updatePublicEventRegistrationAction,
  updatePublicEventRegistrationStatusAction,
  type EventsPublicActionState,
} from '../public-actions'
import {
  PUBLIC_REGISTRANT_ATTENDANCES,
  PUBLIC_REGISTRANT_STATUSES,
  publicRegistrantSearchMatches,
  type PublicRegistrantDeskRow,
  type PublicRegistrantDeskTier,
  type PublicRegistrantSearchHit,
} from '../public-registrants'

type Props = {
  eventId: string
  rows: PublicRegistrantDeskRow[]
  tiers: PublicRegistrantDeskTier[]
}

const initial: EventsPublicActionState = {}

function formatCheckIn(iso: string | null) {
  if (!iso) return '—'
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime()) || d.getTime() === 0) return '—'
    return d.toISOString().replace('T', ' ').slice(0, 16)
  } catch {
    return '—'
  }
}

function Feedback({ state }: { state: EventsPublicActionState }) {
  if (state.error) {
    return (
      <p className="sf-events-manage-error" role="alert">
        {state.error}
      </p>
    )
  }
  if (state.ok && state.message) {
    return (
      <p className="sf-events-manage-ok" role="status">
        {state.message}
      </p>
    )
  }
  return null
}

export function EventRegistrantDesk({ eventId, rows, tiers }: Props) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<PublicRegistrantSearchHit[]>([])
  const [searching, startSearch] = useTransition()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [addUser, setAddUser] = useState<PublicRegistrantSearchHit | null>(null)
  const [status, setStatus] = useState('registered')
  const [ticketTierId, setTicketTierId] = useState('')
  const [guests, setGuests] = useState('1')
  const [attendance, setAttendance] = useState('in_person')
  const [notes, setNotes] = useState('')
  const [addTierId, setAddTierId] = useState('')

  const [updateState, updateAction, updatePending] = useActionState(
    updatePublicEventRegistrationAction,
    initial,
  )
  const [addState, addAction, addPending] = useActionState(
    addPublicEventRegistrationAction,
    initial,
  )
  const [statusState, statusAction, statusPending] = useActionState(
    updatePublicEventRegistrationStatusAction,
    initial,
  )
  const [checkInState, checkInAction, checkInPending] = useActionState(
    checkInPublicEventRegistrationAction,
    initial,
  )

  const busy = updatePending || addPending || statusPending || checkInPending
  const editing = editingId ? rows.find((row) => row.id === editingId) : null

  useEffect(() => {
    if (updateState.ok || addState.ok || statusState.ok || checkInState.ok) {
      if (addState.ok) setAddUser(null)
      if (updateState.ok) setEditingId(null)
      router.refresh()
    }
  }, [updateState, addState, statusState, checkInState, router])

  useEffect(() => {
    if (!editing) return
    setStatus(editing.status)
    setTicketTierId(editing.ticketTierId)
    setGuests(String(editing.guests || 1))
    setAttendance(editing.attendance || 'in_person')
    setNotes(editing.notes || '')
  }, [editing])

  const visibleRows = useMemo(() => {
    const q = query.trim()
    if (!q) return rows
    return rows.filter((row) =>
      publicRegistrantSearchMatches({
        query: q,
        name: row.name,
        email: row.email,
        handle: row.handle,
      }),
    )
  }, [rows, query])

  function onSearch(next: string) {
    setQuery(next)
    const trimmed = next.trim()
    if (!trimmed) {
      setHits([])
      return
    }
    startSearch(async () => {
      try {
        const found = await searchPublicEventRegistrantsAction(eventId, trimmed)
        setHits(found)
      } catch {
        setHits([])
      }
    })
  }

  function openEdit(registrationId: string) {
    setAddUser(null)
    setEditingId(registrationId)
  }

  function openAdd(hit: PublicRegistrantSearchHit) {
    setEditingId(null)
    setAddUser(hit)
    setAddTierId('')
  }

  return (
    <section className="sf-events-registrant-desk" aria-label="Registrants">
      <h2>Registrants</h2>
      <p className="settings-hint">
        Search a username, name, or email. Edit stays on this event.
      </p>

      <label className="settings-field">
        <span>Search</span>
        <input
          type="search"
          value={query}
          onChange={(e) => onSearch(e.target.value)}
          autoComplete="off"
          placeholder="Username, name, or email"
        />
      </label>
      {searching ? <p className="settings-hint">Searching…</p> : null}
      {hits.length > 0 ? (
        <ul className="sf-events-manage-hits">
          {hits.map((hit) => (
            <li key={`${hit.userId || 'guest'}-${hit.registrationId || 'add'}`}>
              <span>
                {hit.displayName || hit.name}
                {hit.handle ? ` (@${hit.handle})` : ''}
              </span>
              {hit.registrationId ? (
                <button
                  type="button"
                  className="sf-public-btn sf-public-btn-ghost"
                  onClick={() => openEdit(hit.registrationId)}
                >
                  Edit
                </button>
              ) : hit.offerAdd ? (
                <button
                  type="button"
                  className="sf-public-btn sf-public-btn-primary"
                  onClick={() => openAdd(hit)}
                >
                  Add
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <Feedback state={updateState} />
      <Feedback state={addState} />
      <Feedback state={statusState} />
      <Feedback state={checkInState} />

      {visibleRows.length === 0 ? (
        <p className="settings-hint">No registrants match this event.</p>
      ) : (
        <div className="sf-events-manage-table-wrap">
          <table className="sf-events-manage-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Username</th>
                <th scope="col">Ticket type</th>
                <th scope="col">Guests</th>
                <th scope="col">Status</th>
                <th scope="col">Check-in</th>
                <th scope="col">Games</th>
                <th scope="col">Visits</th>
                <th scope="col">Level</th>
                <th scope="col">Badge</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => (
                <tr key={row.id}>
                  <td>{row.name || '—'}</td>
                  <td>{row.handle ? `@${row.handle}` : '—'}</td>
                  <td>{row.ticketTierTitle || '—'}</td>
                  <td>{row.guests}</td>
                  <td>{row.status}</td>
                  <td>{formatCheckIn(row.checkedInAt)}</td>
                  <td>{row.userId ? row.games : '—'}</td>
                  <td>{row.userId ? row.visits : '—'}</td>
                  <td>{row.userId ? row.levelTitle || '—' : '—'}</td>
                  <td>
                    {row.userId && row.badgeMediaId ? (
                      // eslint-disable-next-line @next/next/no-img-element -- Media library redirect
                      <img
                        className="sf-events-membership-badge-img"
                        src={`/api/media/${encodeURIComponent(row.badgeMediaId)}`}
                        alt={row.levelTitle || 'Badge'}
                        width={32}
                        height={32}
                      />
                    ) : row.userId && row.levelTitle ? (
                      row.levelTitle
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <div className="sf-events-registrant-desk-actions">
                      {row.status === 'pending' ? (
                        <form action={statusAction}>
                          <input type="hidden" name="eventId" value={eventId} />
                          <input type="hidden" name="id" value={row.id} />
                          <input type="hidden" name="status" value="registered" />
                          <button
                            type="submit"
                            className="sf-public-btn sf-public-btn-primary"
                            disabled={busy}
                          >
                            Approve
                          </button>
                        </form>
                      ) : null}
                      {row.status !== 'cancelled' ? (
                        <form action={statusAction}>
                          <input type="hidden" name="eventId" value={eventId} />
                          <input type="hidden" name="id" value={row.id} />
                          <input type="hidden" name="status" value="cancelled" />
                          <button
                            type="submit"
                            className="sf-public-btn sf-public-btn-ghost"
                            disabled={busy}
                          >
                            Cancel
                          </button>
                        </form>
                      ) : null}
                      {row.status === 'registered' && !row.checkedInAt ? (
                        <form action={checkInAction}>
                          <input type="hidden" name="eventId" value={eventId} />
                          <input type="hidden" name="id" value={row.id} />
                          <button
                            type="submit"
                            className="sf-public-btn sf-public-btn-ghost"
                            disabled={busy}
                          >
                            Check in
                          </button>
                        </form>
                      ) : null}
                      <button
                        type="button"
                        className="sf-public-btn sf-public-btn-ghost"
                        onClick={() =>
                          setEditingId((id) => (id === row.id ? null : row.id))
                        }
                      >
                        {editingId === row.id ? 'Close' : 'Edit'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {addUser ? (
        <form action={addAction} className="sf-events-manage-form sf-events-registrant-desk-form">
          <h3>
            Add {addUser.displayName || addUser.handle || 'member'}
            {addUser.handle ? ` (@${addUser.handle})` : ''}
          </h3>
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="userId" value={addUser.userId} />
          <input type="hidden" name="handle" value={addUser.handle} />
          <label className="settings-field">
            <span>Ticket type</span>
            <select
              name="ticketTierId"
              value={addTierId}
              onChange={(e) => setAddTierId(e.target.value)}
              disabled={busy}
            >
              <option value="">— none —</option>
              {tiers.map((tier) => (
                <option key={tier.id} value={tier.id}>
                  {tier.title}
                </option>
              ))}
            </select>
          </label>
          <div className="sf-events-manage-actions">
            <button
              type="button"
              className="sf-public-btn sf-public-btn-ghost"
              disabled={busy}
              onClick={() => setAddUser(null)}
            >
              Close
            </button>
            <button
              type="submit"
              className="sf-public-btn sf-public-btn-primary"
              disabled={busy}
            >
              {addPending ? 'Adding…' : 'Add registration'}
            </button>
          </div>
        </form>
      ) : null}

      {editing ? (
        <form
          action={updateAction}
          className="sf-events-manage-form sf-events-registrant-desk-form"
        >
          <h3>Edit {editing.name || editing.handle || 'registration'}</h3>
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="id" value={editing.id} />
          <label className="settings-field">
            <span>Status</span>
            <select
              name="status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              disabled={busy || editing.status === 'pending_payment'}
            >
              {editing.status === 'pending_payment' ? (
                <option value="pending_payment">pending_payment</option>
              ) : null}
              {PUBLIC_REGISTRANT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>Ticket type</span>
            <select
              name="ticketTierId"
              value={ticketTierId}
              onChange={(e) => setTicketTierId(e.target.value)}
              disabled={busy}
            >
              <option value="">— none —</option>
              {tiers.map((tier) => (
                <option key={tier.id} value={tier.id}>
                  {tier.title}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>Guests</span>
            <input
              type="number"
              name="guests"
              min={1}
              max={20}
              step={1}
              value={guests}
              onChange={(e) => setGuests(e.target.value)}
              disabled={busy}
            />
          </label>
          <label className="settings-field">
            <span>Attendance</span>
            <select
              name="attendance"
              value={attendance}
              onChange={(e) => setAttendance(e.target.value)}
              disabled={busy}
            >
              {PUBLIC_REGISTRANT_ATTENDANCES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>Notes</span>
            <textarea
              name="notes"
              rows={3}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              disabled={busy}
            />
          </label>
          <div className="sf-events-manage-actions">
            <button
              type="button"
              className="sf-public-btn sf-public-btn-ghost"
              disabled={busy}
              onClick={() => setEditingId(null)}
            >
              Close
            </button>
            <button
              type="submit"
              className="sf-public-btn sf-public-btn-primary"
              disabled={busy}
            >
              {updatePending ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  )
}
