'use client'

import React, { useActionState, useState, useTransition } from 'react'

import {
  assignPublicStandingManagerAction,
  removePublicStandingManagerAction,
  searchPublicEventManagersAction,
  type EventsPublicActionState,
} from '../public-actions'

type ManagerRow = {
  userId: string
  handle: string
  displayName: string
}

type Props = {
  managers: ManagerRow[]
}

const initial: EventsPublicActionState = {}

export function EventTeamForm({ managers }: Props) {
  const [assignState, assignAction, assignPending] = useActionState(
    assignPublicStandingManagerAction,
    initial,
  )
  const [removeState, removeAction, removePending] = useActionState(
    removePublicStandingManagerAction,
    initial,
  )
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<ManagerRow[]>([])
  const [picked, setPicked] = useState<ManagerRow | null>(null)
  const [searching, startSearch] = useTransition()
  const busy = assignPending || removePending

  function onSearch(next: string) {
    setQuery(next)
    setPicked(null)
    startSearch(async () => {
      const rows = await searchPublicEventManagersAction(next)
      setHits(rows)
    })
  }

  return (
    <div className="sf-events-manage-team">
      <form action={assignAction} className="sf-events-manage-form">
        <label className="settings-field">
          <span>Username</span>
          <input
            type="text"
            name="handle"
            value={picked?.handle || query}
            onChange={(e) => onSearch(e.target.value)}
            disabled={busy}
            autoComplete="off"
            placeholder="Search a username"
          />
        </label>
        <input type="hidden" name="managerUserId" value={picked?.userId ?? ''} />
        {searching ? <p className="settings-hint">Searching…</p> : null}
        {hits.length > 0 ? (
          <ul className="sf-events-manage-hits">
            {hits.map((hit) => (
              <li key={hit.userId}>
                <button
                  type="button"
                  className="sf-public-btn sf-public-btn-ghost"
                  onClick={() => {
                    setPicked(hit)
                    setQuery(hit.handle)
                    setHits([])
                  }}
                >
                  {hit.displayName} (@{hit.handle})
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="sf-events-manage-actions">
          <button
            type="submit"
            className="sf-public-btn sf-public-btn-primary"
            disabled={busy}
          >
            Assign manager
          </button>
        </div>
      </form>
      {assignState.error || removeState.error ? (
        <p className="sf-events-manage-error" role="alert">
          {assignState.error || removeState.error}
        </p>
      ) : null}
      {assignState.ok && assignState.message ? (
        <p className="sf-events-manage-ok" role="status">
          {assignState.message}
        </p>
      ) : null}
      {managers.length === 0 ? (
        <p className="settings-hint">No standing managers yet.</p>
      ) : (
        <ul className="sf-account-events-list">
          {managers.map((manager) => (
            <li key={manager.userId} className="sf-account-events-item">
              <div className="sf-account-events-item-body">
                <strong>{manager.displayName}</strong>
                {manager.handle ? (
                  <p className="settings-hint">@{manager.handle}</p>
                ) : null}
              </div>
              <form action={removeAction}>
                <input type="hidden" name="managerUserId" value={manager.userId} />
                <button
                  type="submit"
                  className="sf-public-btn sf-public-btn-ghost"
                  disabled={busy}
                >
                  Remove
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
