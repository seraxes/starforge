'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { formatPriceModifierInput } from '../price-rules'
import {
  createPublicTicketTierAction,
  deletePublicTicketTierAction,
  updatePublicTicketTierAction,
  type EventsPublicActionState,
} from '../public-actions'
import { TICKET_TIER_KINDS } from '../types'

export type PublicTicketTierRow = {
  id: string
  eventId: string
  title: string
  shortDescription: string
  description: string
  kind: string
  capacity: number | null
  maxPerBooking: number | null
  price: number | null
  memberPrice: number | null
  groupPrices: Array<{ groupId: string; price: number }>
  priceModifier: number
  priceModifierMode: 'amount' | 'percent'
  priceLabel: string
  sortOrder: number
}

type Props = {
  eventId: string
  tiers: PublicTicketTierRow[]
}

const initial: EventsPublicActionState = {}

function groupPricesValue(
  rows: Array<{ groupId: string; price: number }> | undefined,
): string {
  if (!rows?.length) return ''
  return rows.map((row) => `${row.groupId}=${row.price}`).join(', ')
}

function TierFields({
  row,
  busy,
}: {
  row?: PublicTicketTierRow
  busy: boolean
}) {
  const [title, setTitle] = useState(row?.title ?? '')
  const [kind, setKind] = useState(row?.kind ?? 'general')
  const [price, setPrice] = useState(row?.price == null ? '' : String(row.price))
  const [memberPrice, setMemberPrice] = useState(
    row?.memberPrice == null ? '' : String(row.memberPrice),
  )
  const [groupPrices, setGroupPrices] = useState(groupPricesValue(row?.groupPrices))
  const [priceModifier, setPriceModifier] = useState(
    row
      ? formatPriceModifierInput({
          mode: row.priceModifierMode,
          value: row.priceModifier,
        })
      : '',
  )
  const [priceLabel, setPriceLabel] = useState(row?.priceLabel ?? '')
  const [capacity, setCapacity] = useState(
    row?.capacity == null ? '' : String(row.capacity),
  )
  const [maxPerBooking, setMaxPerBooking] = useState(
    row?.maxPerBooking == null ? '' : String(row.maxPerBooking),
  )
  const [shortDescription, setShortDescription] = useState(row?.shortDescription ?? '')
  const [description, setDescription] = useState(row?.description ?? '')

  return (
    <div className="sf-events-manage-tier-fields">
      <label className="settings-field">
        <span>Title</span>
        <input
          type="text"
          name="title"
          required
          maxLength={200}
          value={title}
          disabled={busy}
          autoComplete="off"
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="settings-field">
        <span>Kind</span>
        <select
          name="kind"
          value={kind}
          disabled={busy}
          onChange={(e) => setKind(e.target.value)}
        >
          {TICKET_TIER_KINDS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </label>
      <label className="settings-field">
        <span>Price</span>
        <input
          type="number"
          name="price"
          step={1}
          value={price}
          disabled={busy}
          placeholder="Event base"
          onChange={(e) => setPrice(e.target.value)}
        />
      </label>
      <label className="settings-field">
        <span>Member price</span>
        <input
          type="number"
          name="memberPrice"
          step={1}
          value={memberPrice}
          disabled={busy}
          placeholder="Optional"
          onChange={(e) => setMemberPrice(e.target.value)}
        />
      </label>
      <label className="settings-field">
        <span>Group prices</span>
        <input
          type="text"
          name="groupPrices"
          value={groupPrices}
          disabled={busy}
          autoComplete="off"
          placeholder="groupId=price, …"
          onChange={(e) => setGroupPrices(e.target.value)}
        />
      </label>
      <label className="settings-field">
        <span>Modifier</span>
        <input
          type="text"
          name="priceModifier"
          value={priceModifier}
          disabled={busy}
          placeholder="0 or 10%"
          autoComplete="off"
          onChange={(e) => setPriceModifier(e.target.value)}
        />
      </label>
      <label className="settings-field">
        <span>Price text</span>
        <input
          type="text"
          name="priceLabel"
          maxLength={80}
          value={priceLabel}
          disabled={busy}
          autoComplete="off"
          onChange={(e) => setPriceLabel(e.target.value)}
        />
      </label>
      <label className="settings-field">
        <span>Capacity</span>
        <input
          type="number"
          name="capacity"
          min={0}
          step={1}
          value={capacity}
          disabled={busy}
          placeholder="Unlimited"
          onChange={(e) => setCapacity(e.target.value)}
        />
      </label>
      <label className="settings-field">
        <span>Max/book</span>
        <input
          type="number"
          name="maxPerBooking"
          min={1}
          max={100}
          step={1}
          value={maxPerBooking}
          disabled={busy}
          onChange={(e) => setMaxPerBooking(e.target.value)}
        />
      </label>
      <label className="settings-field">
        <span>Short description</span>
        <input
          type="text"
          name="shortDescription"
          maxLength={280}
          value={shortDescription}
          disabled={busy}
          onChange={(e) => setShortDescription(e.target.value)}
        />
      </label>
      <label className="settings-field">
        <span>Description</span>
        <input
          type="text"
          name="description"
          maxLength={2000}
          value={description}
          disabled={busy}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
    </div>
  )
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

export function PublicEventTiers({ eventId, tiers }: Props) {
  const router = useRouter()
  const [createOpen, setCreateOpen] = useState(false)
  const [createState, createAction, createPending] = useActionState(
    createPublicTicketTierAction,
    initial,
  )
  const [updateState, updateAction, updatePending] = useActionState(
    updatePublicTicketTierAction,
    initial,
  )
  const [deleteState, deleteAction, deletePending] = useActionState(
    deletePublicTicketTierAction,
    initial,
  )

  useEffect(() => {
    if (createState.ok || updateState.ok || deleteState.ok) {
      setCreateOpen(false)
      router.refresh()
    }
  }, [createState.ok, updateState.ok, deleteState.ok, router])

  const busy = createPending || updatePending || deletePending

  return (
    <section className="sf-events-manage-tiers" aria-label="Ticket types">
      <h2>Ticket types</h2>
      <p className="settings-hint">
        A ticket type with its own price replaces the event base. Member and group
        prices use the same Events quote rules.
      </p>
      {tiers.length === 0 ? (
        <p className="settings-hint">No ticket types yet.</p>
      ) : (
        <ul className="sf-events-manage-tier-list">
          {tiers.map((tier) => (
            <li key={tier.id} className="sf-events-manage-tier">
              <form action={updateAction} className="sf-events-manage-tier-form">
                <input type="hidden" name="id" value={tier.id} />
                <input type="hidden" name="eventId" value={eventId} />
                <input type="hidden" name="sortOrder" value={tier.sortOrder} />
                <TierFields key={`${tier.id}-${tier.title}`} row={tier} busy={busy} />
                <div className="sf-events-manage-actions">
                  <button
                    type="submit"
                    className="sf-public-btn sf-public-btn-primary"
                    disabled={busy}
                  >
                    Save ticket type
                  </button>
                  <button
                    type="submit"
                    formAction={deleteAction}
                    className="sf-public-btn sf-public-btn-ghost"
                    disabled={busy}
                  >
                    Delete
                  </button>
                </div>
              </form>
            </li>
          ))}
        </ul>
      )}
      <Feedback state={updateState} />
      <Feedback state={deleteState} />
      {createOpen ? (
        <form action={createAction} className="sf-events-manage-tier-form">
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="sortOrder" value={tiers.length} />
          <TierFields busy={busy} />
          <div className="sf-events-manage-actions">
            <button
              type="button"
              className="sf-public-btn sf-public-btn-ghost"
              disabled={busy}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="sf-public-btn sf-public-btn-primary"
              disabled={busy}
            >
              Add ticket type
            </button>
          </div>
          <Feedback state={createState} />
        </form>
      ) : (
        <button
          type="button"
          className="sf-public-btn sf-public-btn-ghost"
          disabled={busy}
          onClick={() => setCreateOpen(true)}
        >
          Add ticket type
        </button>
      )}
    </section>
  )
}
