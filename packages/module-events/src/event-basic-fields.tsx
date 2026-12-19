'use client'

import React, { useState } from 'react'
import Link from 'next/link'

import { MemberMediaPicker } from '@/modules/media/api'
import {
  RichEditor,
  type RichEditorMediaPickerProps,
} from '@/modules/rich-editor/api'

import type {
  EventDescriptionDraftInput,
  EventDescriptionDraftResult,
} from './ai-draft-rules'
import { EventDescriptionDraftControls } from './event-description-draft'

export type EventFieldOption = { id: string; label: string }

type SharedFieldProps = {
  disabled?: boolean
}

/** Format Date → `datetime-local` value (local wall clock). */
export function toDatetimeLocalValue(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return ''
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function EventTitleField({
  defaultValue,
  value,
  onChange,
  disabled,
}: SharedFieldProps & {
  defaultValue?: string
  value?: string
  onChange?: (value: string) => void
}) {
  const controlled = value !== undefined
  return (
    <label className="settings-field">
      <span>Title</span>
      <input
        type="text"
        name="title"
        required
        maxLength={200}
        disabled={disabled}
        autoComplete="off"
        {...(controlled
          ? {
              value,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                onChange?.(e.target.value),
            }
          : { defaultValue: defaultValue ?? '' })}
      />
    </label>
  )
}

export function EventCategoryField({
  categories,
  defaultValue,
  value,
  onChange,
  disabled,
  required,
  showAdminLink,
}: SharedFieldProps & {
  categories: EventFieldOption[]
  defaultValue?: string
  value?: string
  onChange?: (value: string) => void
  required?: boolean
  showAdminLink?: boolean
}) {
  const controlled = value !== undefined
  const sole = categories.length === 1 ? categories[0]!.id : ''
  const initial = (defaultValue || '').trim() || sole
  return (
    <label className="settings-field">
      <span>Category</span>
      <select
        name="categoryId"
        required={required}
        disabled={disabled}
        {...(controlled
          ? {
              value,
              onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                onChange?.(e.target.value),
            }
          : { defaultValue: initial })}
      >
        {required && categories.length !== 1 ? (
          <option value="">— choose —</option>
        ) : (
          <option value="">— none —</option>
        )}
        {categories.map((category) => (
          <option key={category.id} value={category.id}>
            {category.label}
          </option>
        ))}
      </select>
      {showAdminLink ? (
        <span className="settings-hint">
          Editorial label for the public hub filter. Featured stays the carousel flag.{' '}
          <Link href="/admin/events/categories">Manage categories</Link>.
        </span>
      ) : (
        <span className="settings-hint">
          Category is the event type on the public hub.
        </span>
      )}
    </label>
  )
}

export function EventVenueField({
  venues,
  defaultValue,
  value,
  onChange,
  disabled,
  label = 'Venue',
  addHref,
}: SharedFieldProps & {
  venues: Array<{ id: string; name: string }>
  defaultValue?: string
  value?: string
  onChange?: (value: string) => void
  label?: string
  addHref?: string
}) {
  const controlled = value !== undefined
  return (
    <label className="settings-field">
      <span>{label}</span>
      <select
        name="venueId"
        disabled={disabled}
        {...(controlled
          ? {
              value,
              onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                onChange?.(e.target.value),
            }
          : { defaultValue: defaultValue ?? '' })}
      >
        <option value="">— none —</option>
        {venues.map((venue) => (
          <option key={venue.id} value={venue.id}>
            {venue.name}
          </option>
        ))}
      </select>
      {addHref ? (
        <span className="settings-hint">
          Pick a published site venue, or one of your fields and avenues.{' '}
          <Link href={addHref}>Add a field or avenue</Link>.
        </span>
      ) : null}
    </label>
  )
}

export function EventCapacityField({
  defaultValue,
  value,
  onChange,
  disabled,
}: SharedFieldProps & {
  defaultValue?: number | string | null
  value?: string
  onChange?: (value: string) => void
}) {
  const controlled = value !== undefined
  return (
    <label className="settings-field">
      <span>Capacity (optional)</span>
      <input
        type="number"
        name="capacity"
        min={0}
        step={1}
        disabled={disabled}
        placeholder="Unlimited"
        {...(controlled
          ? {
              value,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                onChange?.(e.target.value),
            }
          : { defaultValue: defaultValue ?? '' })}
      />
    </label>
  )
}

export function EventScheduleFields({
  startsAt,
  endsAt,
  timezone,
  defaultTimezone,
  disabled,
  controlled,
  requiredStarts,
  onStartsAt,
  onEndsAt,
  onTimezone,
}: SharedFieldProps & {
  startsAt?: string | null
  endsAt?: string | null
  timezone?: string
  defaultTimezone: string
  controlled?: boolean
  requiredStarts?: boolean
  onStartsAt?: (value: string) => void
  onEndsAt?: (value: string) => void
  onTimezone?: (value: string) => void
}) {
  const startsValue = toDatetimeLocalValue(startsAt)
  const endsValue = toDatetimeLocalValue(endsAt)
  const tzValue = timezone ?? defaultTimezone
  return (
    <>
      <label className="settings-field">
        <span>Starts</span>
        <input
          type="datetime-local"
          name="startsAt"
          required={requiredStarts}
          disabled={disabled}
          {...(controlled
            ? {
                value: startsValue,
                onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                  onStartsAt?.(e.target.value),
              }
            : { defaultValue: startsValue })}
        />
      </label>
      <label className="settings-field">
        <span>Ends</span>
        <input
          type="datetime-local"
          name="endsAt"
          disabled={disabled}
          {...(controlled
            ? {
                value: endsValue,
                onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                  onEndsAt?.(e.target.value),
              }
            : { defaultValue: endsValue })}
        />
      </label>
      <label className="settings-field">
        <span>Timezone</span>
        <input
          type="text"
          name="timezone"
          maxLength={80}
          disabled={disabled}
          autoComplete="off"
          placeholder="Europe/Budapest"
          {...(controlled
            ? {
                value: tzValue,
                onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                  onTimezone?.(e.target.value),
              }
            : { defaultValue: tzValue })}
        />
      </label>
    </>
  )
}

export function EventPriceField({
  defaultValue,
  value,
  onChange,
  disabled,
  label = 'Price',
}: SharedFieldProps & {
  defaultValue?: number | string | null
  value?: string
  onChange?: (value: string) => void
  label?: string
}) {
  const controlled = value !== undefined
  return (
    <label className="settings-field">
      <span>{label}</span>
      <input
        type="number"
        name="price"
        step={1}
        disabled={disabled}
        placeholder="Free"
        title="Empty or 0 = free."
        {...(controlled
          ? {
              value,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                onChange?.(e.target.value),
            }
          : { defaultValue: defaultValue ?? '' })}
      />
    </label>
  )
}

export function EventDescriptionField({
  defaultValue,
  value,
  onChange,
  disabled,
  richEditorEnabled,
  MediaPickerComponent,
  aiDraftEnabled,
  aiDraftChrome = 'public',
  eventId,
  draftAction,
}: SharedFieldProps & {
  defaultValue?: string
  value?: string
  onChange?: (value: string) => void
  richEditorEnabled: boolean
  MediaPickerComponent?: React.ComponentType<RichEditorMediaPickerProps>
  aiDraftEnabled?: boolean
  aiDraftChrome?: 'admin' | 'public'
  eventId?: string
  draftAction?: (
    input: EventDescriptionDraftInput,
  ) => Promise<EventDescriptionDraftResult>
}) {
  const [uncontrolled, setUncontrolled] = useState(defaultValue ?? '')
  const [editorEpoch, setEditorEpoch] = useState(0)
  const controlled = value !== undefined
  const current = controlled ? (value ?? '') : uncontrolled
  const setCurrent = (next: string) => {
    if (!controlled) setUncontrolled(next)
    onChange?.(next)
  }
  const showDraft = Boolean(aiDraftEnabled && draftAction)
  return (
    <div className="settings-field settings-field-wide">
      <RichEditor
        key={editorEpoch}
        name="description"
        label="Description"
        disabled={disabled}
        enabled={richEditorEnabled}
        preset="full"
        placeholder="Game / event description…"
        MediaPicker={MediaPickerComponent}
        value={current}
        onChange={setCurrent}
      />
      {showDraft && draftAction ? (
        <EventDescriptionDraftControls
          enabled
          chrome={aiDraftChrome}
          eventId={eventId}
          currentDescription={current}
          disabled={disabled}
          action={draftAction}
          onInsert={(html) => {
            setCurrent(html)
            setEditorEpoch((n) => n + 1)
          }}
        />
      ) : null}
    </div>
  )
}

/** Admin cover stays on MediaPicker. Public cover uses MemberMediaPicker. */
export function EventMemberCoverField({
  value,
  onChange,
  disabled,
  libraryOwnerUserId,
}: SharedFieldProps & {
  value: string
  onChange: (mediaId: string) => void
  libraryOwnerUserId?: string
}) {
  return (
    <div className="settings-field">
      <MemberMediaPicker
        label="Cover"
        value={value}
        onChange={onChange}
        context="event-cover"
        chrome="public"
        shape="wide"
        disabled={disabled}
        libraryOwnerUserId={libraryOwnerUserId}
        hint="Upload a cover or pick one from the organizer library."
      />
      <input type="hidden" name="coverMediaId" value={value} />
    </div>
  )
}

/** Public gallery from the organizer folder library. */
export function EventMemberGalleryField({
  value,
  onChange,
  disabled,
  libraryOwnerUserId,
}: SharedFieldProps & {
  value: string[]
  onChange: (mediaIds: string[]) => void
  libraryOwnerUserId?: string
}) {
  const [draft, setDraft] = React.useState('')
  return (
    <div className="settings-field settings-field-wide">
      <span>Gallery</span>
      <p className="settings-hint">
        Extra images from the organizer library. Cover stays in Basics.
      </p>
      {value.length > 0 ? (
        <ul className="sf-events-manage-gallery">
          {value.map((id) => (
            <li key={id} className="sf-events-manage-gallery-item">
              {/* eslint-disable-next-line @next/next/no-img-element -- Media library redirect */}
              <img src={`/api/media/${encodeURIComponent(id)}`} alt="" />
              <button
                type="button"
                className="sf-public-btn sf-public-btn-ghost"
                disabled={disabled}
                onClick={() => onChange(value.filter((item) => item !== id))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="settings-hint">No gallery images yet.</p>
      )}
      <MemberMediaPicker
        key={value.join(',') || 'empty-gallery'}
        label="Add image"
        value={draft}
        onChange={(mediaId) => {
          const id = mediaId.trim()
          setDraft('')
          if (!id || value.includes(id)) return
          onChange([...value, id])
        }}
        context="event-gallery"
        chrome="public"
        shape="wide"
        disabled={disabled}
        libraryOwnerUserId={libraryOwnerUserId}
        hint="Upload an image or pick one from the organizer library."
      />
      <input type="hidden" name="galleryMediaIdsJson" value={JSON.stringify(value)} />
    </div>
  )
}
