'use client'

import React, { useActionState, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

import type { UserGroupOption } from '@/core/acl/types'

import {
  EventSoldRuleFields,
  IdSuggestField,
  RecurringFields,
  TimePriceBandsFields,
  VisibilityFields,
} from '../admin/events-form-fields'
import {
  EventCapacityField,
  EventCategoryField,
  EventDescriptionField,
  EventMemberCoverField,
  EventMemberGalleryField,
  EventPriceField,
  EventScheduleFields,
  EventTitleField,
  EventVenueField,
  toDatetimeLocalValue,
  type EventFieldOption,
} from '../event-basic-fields'
import type { TierPriceRules } from '../price-rules'
import {
  createPublicEventAction,
  draftPublicEventDescriptionAction,
  updatePublicEventAction,
  type EventsPublicActionState,
} from '../public-actions'
import {
  PUBLIC_EVENT_SECTIONS,
  publicEventsManageEditPath,
  type PublicEventSection,
} from '../public-manage'
import type { EventSeriesPattern } from '../series'
import { EVENT_STATUSES } from '../types'
import { PublicEventTiers, type PublicTicketTierRow } from './PublicEventTiers'

type VenueOpt = { id: string; name: string }

export type EventBasicFormRow = {
  id?: string
  title?: string
  categoryId?: string
  startsAt?: string | null
  endsAt?: string | null
  timezone?: string
  venueId?: string
  coverMediaId?: string
  description?: string
  capacity?: number | null
  price?: number | null
  status?: string
  listed?: boolean
  featured?: boolean
  hasAccessPassword?: boolean
  accessTags?: string[]
  waitlistEnabled?: boolean
  requireApproval?: boolean
  registrationOpensAt?: string | null
  registrationClosesAt?: string | null
  registrationFormId?: string
  signupNote?: string
  termsUrl?: string
  currency?: string
  priceRules?: TierPriceRules
  galleryMediaIds?: string[]
  selfCancelEnabled?: boolean
  switchEnabled?: boolean
  cancellationClosesAt?: string | null
  selfCancelRefund?: boolean
  organizerPartyIds?: string[]
  speakerPartyIds?: string[]
  sponsorPartyIds?: string[]
  merchantUserId?: string
  seriesId?: string
  seriesPattern?: EventSeriesPattern | null
  seriesDateCount?: number
}

type Props = {
  mode: 'create' | 'edit'
  locale: string
  row?: EventBasicFormRow
  venues: VenueOpt[]
  categories: EventFieldOption[]
  groups: UserGroupOption[]
  forms: EventFieldOption[]
  parties: EventFieldOption[]
  defaultTimezone: string
  richEditorEnabled: boolean
  manageHref: string
  isStaff: boolean
  paymentsAllowed: boolean
  merchantUserId: string
  addPlaceHref?: string
  tiers?: PublicTicketTierRow[]
  libraryOwnerUserId?: string
  aiDraftEnabled?: boolean
}

const initial: EventsPublicActionState = {}

const SECTION_LABELS: Record<PublicEventSection, string> = {
  listing: 'More listing',
  registration: 'Registration',
  tickets: 'Tickets and pricing',
  recurring: 'Recurring',
  gallery: 'Gallery',
  selfService: 'Self-service',
  people: 'People',
  payments: 'Payments',
}

export function EventBasicForm({
  mode,
  locale,
  row,
  venues,
  categories,
  groups,
  forms,
  parties,
  defaultTimezone,
  richEditorEnabled,
  manageHref,
  isStaff,
  paymentsAllowed,
  merchantUserId,
  addPlaceHref,
  tiers = [],
  libraryOwnerUserId,
  aiDraftEnabled = false,
}: Props) {
  const router = useRouter()
  const action = mode === 'create' ? createPublicEventAction : updatePublicEventAction
  const [state, formAction, pending] = useActionState(action, initial)
  const soleCategory = categories.length === 1 ? categories[0]!.id : ''
  const [title, setTitle] = useState(row?.title ?? '')
  const [categoryId, setCategoryId] = useState(row?.categoryId || soleCategory)
  const [startsAt, setStartsAt] = useState(row?.startsAt ?? '')
  const [endsAt, setEndsAt] = useState(row?.endsAt ?? '')
  const [timezone, setTimezone] = useState(row?.timezone || defaultTimezone)
  const [venueId, setVenueId] = useState(row?.venueId ?? '')
  const [coverMediaId, setCoverMediaId] = useState(row?.coverMediaId ?? '')
  const [description, setDescription] = useState(row?.description ?? '')
  const [capacity, setCapacity] = useState(
    row?.capacity == null ? '' : String(row.capacity),
  )
  const [price, setPrice] = useState(row?.price == null ? '' : String(row.price))
  const [status, setStatus] = useState(row?.status ?? 'draft')
  const [registrationOpensAt, setRegistrationOpensAt] = useState(
    toDatetimeLocalValue(row?.registrationOpensAt),
  )
  const [registrationClosesAt, setRegistrationClosesAt] = useState(
    toDatetimeLocalValue(row?.registrationClosesAt),
  )
  const [registrationFormId, setRegistrationFormId] = useState(
    row?.registrationFormId ?? '',
  )
  const [signupNote, setSignupNote] = useState(row?.signupNote ?? '')
  const [termsUrl, setTermsUrl] = useState(row?.termsUrl ?? '')
  const [currency, setCurrency] = useState(row?.currency ?? '')
  const [galleryMediaIds, setGalleryMediaIds] = useState(row?.galleryMediaIds ?? [])
  const [cancellationClosesAt, setCancellationClosesAt] = useState(
    toDatetimeLocalValue(row?.cancellationClosesAt),
  )
  const [merchantId, setMerchantId] = useState(row?.merchantUserId ?? '')
  const [openSections, setOpenSections] = useState<PublicEventSection[]>([])

  useEffect(() => {
    if (!state.ok || !state.id) return
    const editPath = publicEventsManageEditPath(state.id)
    router.push(`/${locale}${editPath}`)
    router.refresh()
  }, [state.ok, state.id, locale, router])

  const categoryRequired = categories.length > 0
  const visibleSections = useMemo(
    () =>
      PUBLIC_EVENT_SECTIONS.filter(
        (section) => section !== 'payments' || paymentsAllowed,
      ),
    [paymentsAllowed],
  )

  function toggleSection(section: PublicEventSection) {
    setOpenSections((prev) =>
      prev.includes(section)
        ? prev.filter((item) => item !== section)
        : [...prev, section],
    )
  }

  function sectionOpen(section: PublicEventSection) {
    return openSections.includes(section)
  }

  return (
    <>
      <form action={formAction} className="sf-events-manage-form">
        {row?.id ? <input type="hidden" name="id" value={row.id} /> : null}
        <input
          type="hidden"
          name="openSectionsJson"
          value={JSON.stringify(openSections)}
        />
        <fieldset className="sf-events-manage-basic">
          <legend>Basics</legend>
          <EventTitleField value={title} onChange={setTitle} disabled={pending} />
          <EventCategoryField
            categories={categories}
            value={categoryId}
            onChange={setCategoryId}
            disabled={pending}
            required={categoryRequired}
          />
          <EventMemberCoverField
            value={coverMediaId}
            onChange={setCoverMediaId}
            disabled={pending}
            libraryOwnerUserId={libraryOwnerUserId}
          />
          <EventScheduleFields
            startsAt={startsAt}
            endsAt={endsAt}
            timezone={timezone}
            defaultTimezone={defaultTimezone}
            disabled={pending}
            controlled
            requiredStarts
            onStartsAt={setStartsAt}
            onEndsAt={setEndsAt}
            onTimezone={setTimezone}
          />
          <EventVenueField
            venues={venues}
            value={venueId}
            onChange={setVenueId}
            disabled={pending}
            label="Field or avenue"
            addHref={addPlaceHref}
          />
          <label className="settings-field">
            <span>Registration opens (optional)</span>
            <input
              type="datetime-local"
              name="registrationOpensAt"
              value={registrationOpensAt}
              disabled={pending}
              onChange={(e) => setRegistrationOpensAt(e.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>Registration closes (optional)</span>
            <input
              type="datetime-local"
              name="registrationClosesAt"
              value={registrationClosesAt}
              disabled={pending}
              onChange={(e) => setRegistrationClosesAt(e.target.value)}
            />
          </label>
          <EventDescriptionField
            value={description}
            onChange={setDescription}
            disabled={pending}
            richEditorEnabled={richEditorEnabled}
            aiDraftEnabled={aiDraftEnabled}
            aiDraftChrome="public"
            eventId={row?.id}
            draftAction={draftPublicEventDescriptionAction}
          />
          <EventCapacityField
            value={capacity}
            onChange={setCapacity}
            disabled={pending}
          />
          <EventPriceField value={price} onChange={setPrice} disabled={pending} />
        </fieldset>

        <div className="sf-events-manage-sections">
          {visibleSections.map((section) => {
            const open = sectionOpen(section)
            return (
              <section
                key={section}
                className={`sf-events-manage-section${open ? ' is-open' : ''}`}
              >
                <button
                  type="button"
                  className="sf-events-manage-section-toggle"
                  aria-expanded={open}
                  onClick={() => toggleSection(section)}
                >
                  {SECTION_LABELS[section]}
                </button>
                {open ? (
                  <div className="sf-events-manage-section-body">
                    {section === 'listing' ? (
                      <>
                        <label className="settings-field">
                          <span>Status</span>
                          <select
                            name="status"
                            value={status}
                            disabled={pending}
                            onChange={(e) => setStatus(e.target.value)}
                          >
                            {EVENT_STATUSES.map((item) => (
                              <option key={item} value={item}>
                                {item}
                              </option>
                            ))}
                          </select>
                        </label>
                        <VisibilityFields
                          listed={row?.listed !== false}
                          featured={row?.featured === true}
                          hasAccessPassword={Boolean(row?.hasAccessPassword)}
                          accessTags={row?.accessTags ?? ['public']}
                          groups={groups}
                          disabled={pending}
                          showFeatured={isStaff}
                          showManageLink={false}
                          legend="Listing"
                        />
                      </>
                    ) : null}
                    {section === 'registration' ? (
                      <>
                        <label className="settings-field settings-flag">
                          <input
                            type="checkbox"
                            name="waitlistEnabled"
                            value="1"
                            defaultChecked={row?.waitlistEnabled !== false}
                            disabled={pending}
                          />
                          <span>Enable waitlist when full</span>
                        </label>
                        <label className="settings-field settings-flag">
                          <input
                            type="checkbox"
                            name="requireApproval"
                            value="1"
                            defaultChecked={row?.requireApproval === true}
                            disabled={pending}
                          />
                          <span>Require approval</span>
                        </label>
                        <label className="settings-field">
                          <span>Registration form</span>
                          <select
                            name="registrationFormId"
                            value={registrationFormId}
                            disabled={pending}
                            onChange={(e) => setRegistrationFormId(e.target.value)}
                          >
                            <option value="">Use category form</option>
                            {forms.map((form) => (
                              <option key={form.id} value={form.id}>
                                {form.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="settings-field settings-field-wide">
                          <span>Signup note</span>
                          <textarea
                            name="signupNote"
                            rows={3}
                            maxLength={4000}
                            value={signupNote}
                            disabled={pending}
                            onChange={(e) => setSignupNote(e.target.value)}
                          />
                        </label>
                        <label className="settings-field">
                          <span>Terms URL</span>
                          <input
                            type="url"
                            name="termsUrl"
                            maxLength={2000}
                            value={termsUrl}
                            disabled={pending}
                            autoComplete="off"
                            onChange={(e) => setTermsUrl(e.target.value)}
                          />
                        </label>
                      </>
                    ) : null}
                    {section === 'tickets' ? (
                      <>
                        <p className="settings-hint">
                          Time bands, sold rule, and currency. Ticket types save on
                          their own after the event exists. Member and group prices
                          live on each ticket type.
                        </p>
                        <label className="settings-field">
                          <span>Currency</span>
                          <input
                            type="text"
                            name="currency"
                            maxLength={3}
                            value={currency}
                            disabled={pending}
                            autoComplete="off"
                            placeholder="Site default"
                            onChange={(e) => setCurrency(e.target.value)}
                          />
                        </label>
                        <TimePriceBandsFields
                          rules={row?.priceRules}
                          busy={pending}
                          chrome="public"
                        />
                        <EventSoldRuleFields rules={row?.priceRules} busy={pending} />
                        {mode === 'create' ? (
                          <p className="settings-hint">
                            Save the event first to add ticket types.
                          </p>
                        ) : null}
                      </>
                    ) : null}
                    {section === 'recurring' ? (
                      <RecurringFields
                        busy={pending}
                        seriesId={row?.seriesId}
                        seriesPattern={row?.seriesPattern}
                        seriesDateCount={row?.seriesDateCount}
                        chrome="public"
                      />
                    ) : null}
                    {section === 'gallery' ? (
                      <EventMemberGalleryField
                        value={galleryMediaIds}
                        onChange={setGalleryMediaIds}
                        disabled={pending}
                        libraryOwnerUserId={libraryOwnerUserId}
                      />
                    ) : null}
                    {section === 'selfService' ? (
                      <>
                        <label className="settings-field settings-flag">
                          <input
                            type="checkbox"
                            name="selfCancelEnabled"
                            value="1"
                            defaultChecked={row?.selfCancelEnabled === true}
                            disabled={pending}
                          />
                          <span>Allow self-cancel</span>
                        </label>
                        <label className="settings-field settings-flag">
                          <input
                            type="checkbox"
                            name="switchEnabled"
                            value="1"
                            defaultChecked={row?.switchEnabled === true}
                            disabled={pending}
                          />
                          <span>Allow Switch-to</span>
                        </label>
                        <label className="settings-field">
                          <span>Allow until</span>
                          <input
                            type="datetime-local"
                            name="cancellationClosesAt"
                            value={cancellationClosesAt}
                            disabled={pending}
                            onChange={(e) => setCancellationClosesAt(e.target.value)}
                          />
                        </label>
                        <label className="settings-field settings-flag">
                          <input
                            type="checkbox"
                            name="selfCancelRefund"
                            value="1"
                            defaultChecked={row?.selfCancelRefund === true}
                            disabled={pending}
                          />
                          <span>Offer refund request on self-cancel</span>
                        </label>
                      </>
                    ) : null}
                    {section === 'people' ? (
                      <>
                        <p className="settings-hint">
                          Public organizer parties. Manager assignment stays on the
                          team desk.
                        </p>
                        <IdSuggestField
                          name="organizerPartyIdsJson"
                          label="Organizers"
                          options={parties}
                          value={Array.from(
                            new Set([
                              ...(row?.organizerPartyIds ?? []),
                              ...(row?.speakerPartyIds ?? []),
                            ]),
                          )}
                          disabled={pending}
                          placeholder="Add organizer…"
                        />
                        <IdSuggestField
                          name="sponsorPartyIdsJson"
                          label="Sponsors"
                          options={parties}
                          value={row?.sponsorPartyIds ?? []}
                          disabled={pending}
                          placeholder="Add sponsor…"
                        />
                      </>
                    ) : null}
                    {section === 'payments' ? (
                      <label className="settings-field">
                        <span>Collect as merchant</span>
                        <select
                          name="merchantUserId"
                          value={merchantId}
                          disabled={pending}
                          onChange={(e) => setMerchantId(e.target.value)}
                        >
                          <option value="">Site payments</option>
                          {merchantUserId ? (
                            <option value={merchantUserId}>This organizer</option>
                          ) : null}
                        </select>
                      </label>
                    ) : null}
                  </div>
                ) : null}
              </section>
            )
          })}
        </div>

        {state.error ? (
          <p className="sf-events-manage-error" role="alert">
            {state.error}
          </p>
        ) : null}
        {state.ok && state.message ? (
          <p className="sf-events-manage-ok" role="status">
            {state.message}
          </p>
        ) : null}
        <div className="sf-events-manage-actions">
          <a href={manageHref} className="sf-public-btn sf-public-btn-ghost">
            Cancel
          </a>
          <button
            type="submit"
            name="intent"
            value="draft"
            className="sf-public-btn sf-public-btn-ghost"
            disabled={pending}
          >
            Save draft
          </button>
          <button
            type="submit"
            name="intent"
            value="publish"
            className="sf-public-btn sf-public-btn-primary"
            disabled={pending}
          >
            Publish
          </button>
        </div>
      </form>
      {mode === 'edit' && row?.id && sectionOpen('tickets') ? (
        <PublicEventTiers eventId={row.id} tiers={tiers} />
      ) : null}
    </>
  )
}
