'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { AccessTagsField } from '@/components/admin/AccessTagsField'
import type { UserGroupOption } from '@/core/acl/types'
import type { MapClientConfig } from '@/core/maps/types'
import { VenueLocationMap } from '@/modules/maps/api'

import {
  EventDescriptionField,
  EventMemberCoverField,
  EventMemberGalleryField,
} from '../event-basic-fields'
import {
  createPublicVenueAction,
  deletePublicVenueAction,
  geocodePublicVenueAction,
  updatePublicVenueAction,
  type EventsPublicActionState,
} from '../public-actions'
import { publicEventsVenueEditPath } from '../public-manage'
import { ORGANIZER_PLACE_KINDS, type VenueKind } from '../types'
import { venueKindLabel } from '../venue-access'

export type PublicVenueFormRow = {
  id: string
  name: string
  kind: VenueKind
  address: string
  description: string
  latitude: number | null
  longitude: number | null
  coverMediaId: string
  galleryMediaIds: string[]
  accessTags: string[]
}

type Props = {
  mode: 'create' | 'edit'
  locale: string
  row?: PublicVenueFormRow
  groups: UserGroupOption[]
  mapsEnabled: boolean
  mapClientConfig: MapClientConfig | null
  richEditorEnabled: boolean
  listHref: string
  libraryOwnerUserId?: string
}

const initial: EventsPublicActionState = {}

export function PublicVenueForm({
  mode,
  locale,
  row,
  groups,
  mapsEnabled,
  mapClientConfig,
  richEditorEnabled,
  listHref,
  libraryOwnerUserId,
}: Props) {
  const router = useRouter()
  const action = mode === 'create' ? createPublicVenueAction : updatePublicVenueAction
  const [state, formAction, pending] = useActionState(action, initial)
  const [deleteState, deleteAction, deletePending] = useActionState(
    deletePublicVenueAction,
    initial,
  )
  const [geocodeState, geocodeAction, geocodePending] = useActionState(
    geocodePublicVenueAction,
    initial,
  )
  const [name, setName] = useState(row?.name ?? '')
  const [kind, setKind] = useState(
    row?.kind === 'avenue' ? 'avenue' : 'field',
  )
  const [address, setAddress] = useState(row?.address ?? '')
  const [description, setDescription] = useState(row?.description ?? '')
  const [latitude, setLatitude] = useState(
    typeof row?.latitude === 'number' ? String(row.latitude) : '',
  )
  const [longitude, setLongitude] = useState(
    typeof row?.longitude === 'number' ? String(row.longitude) : '',
  )
  const [coverMediaId, setCoverMediaId] = useState(row?.coverMediaId ?? '')
  const [galleryMediaIds, setGalleryMediaIds] = useState(row?.galleryMediaIds ?? [])
  const [accessTags, setAccessTags] = useState(
    row?.accessTags?.length ? [...row.accessTags] : ['public'],
  )

  useEffect(() => {
    if (state.ok && state.id) {
      router.push(`/${locale}${publicEventsVenueEditPath(state.id)}`)
      router.refresh()
      return
    }
    if (deleteState.ok) {
      router.push(listHref)
      router.refresh()
      return
    }
    if (geocodeState.ok) router.refresh()
  }, [state.ok, state.id, deleteState.ok, geocodeState.ok, locale, listHref, router])

  const busy = pending || deletePending || geocodePending
  const latNum = latitude.trim() === '' ? null : Number(latitude)
  const lngNum = longitude.trim() === '' ? null : Number(longitude)
  const latOk = latNum != null && Number.isFinite(latNum) ? latNum : null
  const lngOk = lngNum != null && Number.isFinite(lngNum) ? lngNum : null
  const error = state.error || deleteState.error || geocodeState.error
  const okMessage = state.message || deleteState.message || geocodeState.message

  return (
    <>
      <form action={formAction} className="sf-events-manage-form">
        {row?.id ? <input type="hidden" name="id" value={row.id} /> : null}
        <fieldset className="sf-events-manage-basic">
          <legend>{mode === 'create' ? 'Add field or avenue' : 'Place'}</legend>
          <label className="settings-field">
            <span>Name</span>
            <input
              type="text"
              name="name"
              required
              maxLength={200}
              value={name}
              disabled={busy}
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>Kind</span>
            <select
              name="kind"
              value={kind}
              disabled={busy}
              onChange={(e) =>
                setKind(e.target.value === 'avenue' ? 'avenue' : 'field')
              }
            >
              {ORGANIZER_PLACE_KINDS.map((item) => (
                <option key={item} value={item}>
                  {venueKindLabel(item)}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>Address</span>
            <input
              type="text"
              name="address"
              maxLength={2000}
              value={address}
              disabled={busy}
              autoComplete="off"
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
          <EventDescriptionField
            value={description}
            onChange={setDescription}
            disabled={busy}
            richEditorEnabled={richEditorEnabled}
          />
          <EventMemberCoverField
            value={coverMediaId}
            onChange={setCoverMediaId}
            disabled={busy}
            libraryOwnerUserId={libraryOwnerUserId}
          />
          <EventMemberGalleryField
            value={galleryMediaIds}
            onChange={setGalleryMediaIds}
            disabled={busy}
            libraryOwnerUserId={libraryOwnerUserId}
          />
          <fieldset className="sf-events-manage-location">
            <legend>Location</legend>
            <div className="sf-venues-location-grid">
              <label className="settings-field">
                <span>Latitude</span>
                <input
                  type="number"
                  name="latitude"
                  step="any"
                  min={-90}
                  max={90}
                  value={latitude}
                  disabled={busy}
                  onChange={(e) => setLatitude(e.target.value)}
                />
              </label>
              <label className="settings-field">
                <span>Longitude</span>
                <input
                  type="number"
                  name="longitude"
                  step="any"
                  min={-180}
                  max={180}
                  value={longitude}
                  disabled={busy}
                  onChange={(e) => setLongitude(e.target.value)}
                />
              </label>
            </div>
            {mapsEnabled && mapClientConfig ? (
              <VenueLocationMap
                clientConfig={mapClientConfig}
                latitude={latOk}
                longitude={lngOk}
                disabled={busy}
                height="16rem"
                onPick={(lat, lng) => {
                  setLatitude(String(Number(lat.toFixed(6))))
                  setLongitude(String(Number(lng.toFixed(6))))
                }}
              />
            ) : (
              <p className="settings-hint">
                Enable Maps to place a pin. Latitude and longitude still save
                without it.
              </p>
            )}
          </fieldset>
          <AccessTagsField
            value={accessTags}
            groups={groups}
            disabled={busy}
            legend="Who can see"
            showManageLink={false}
            onChange={setAccessTags}
          />
          <input type="hidden" name="accessTagsJson" value={JSON.stringify(accessTags)} />
        </fieldset>
        {error ? (
          <p className="sf-events-manage-error" role="alert">
            {error}
          </p>
        ) : null}
        {okMessage && (state.ok || deleteState.ok || geocodeState.ok) ? (
          <p className="sf-events-manage-ok" role="status">
            {okMessage}
          </p>
        ) : null}
        <div className="sf-events-manage-actions">
          <a href={listHref} className="sf-public-btn sf-public-btn-ghost">
            Cancel
          </a>
          <button
            type="submit"
            className="sf-public-btn sf-public-btn-primary"
            disabled={busy}
          >
            {pending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
      {mode === 'edit' && row?.id ? (
        <div className="sf-events-manage-actions">
          <form action={geocodeAction}>
            <input type="hidden" name="id" value={row.id} />
            <button
              type="submit"
              className="sf-public-btn sf-public-btn-ghost"
              disabled={busy}
            >
              {geocodePending ? 'Geocoding…' : 'Geocode'}
            </button>
          </form>
          <form action={deleteAction}>
            <input type="hidden" name="id" value={row.id} />
            <button
              type="submit"
              className="sf-public-btn sf-public-btn-ghost"
              disabled={busy}
              onClick={(e) => {
                if (!window.confirm(`Delete “${row.name}”?`)) e.preventDefault()
              }}
            >
              {deletePending ? 'Deleting…' : 'Delete'}
            </button>
          </form>
        </div>
      ) : null}
    </>
  )
}
