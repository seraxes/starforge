'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'

import {
  approveOnboardingRequiredIconAction,
  clearOnboardingRequiredIconAction,
  createOnboardingCallAction,
  createOnboardingEventAction,
  createOnboardingNoteAction,
  deleteOnboardingEventAction,
  fillOnboardingEventConfirmationAction,
  saveOnboardingFollowUpAction,
  saveOnboardingValidUntilAction,
  sendOnboardingEventConfirmationAction,
  setOnboardingEventOutcomeAction,
  updateOnboardingCallAction,
  updateOnboardingEventAction,
  updateOnboardingPersonStatusAction,
  type OnboardingAdminActionState,
} from '../actions'
import { formatConfirmationClipboard } from '../confirmation'
import { eventTypesForExistingCard, eventTypesForNewCard } from '../event-type-catalog-rules'
import { outcomesForEventKind } from '../procedure-rules'
import type { FormFieldDef } from '@/modules/forms/api'

import type { PersonFormAnswerBlock } from '../person-form-answers'
import type { RequiredIconRow, RequiredIconState } from '../required-icons'
import { OnboardingCompanyContractSendPanel } from './company-contract-send-panel'
import { OnboardingStatusFormEditor } from '../public/status-form-editor'
import {
  ONBOARDING_DOCUMENT_KIND_LABELS,
  ONBOARDING_DOCUMENT_KINDS,
  validUntilState,
  type OnboardingDocumentKind,
} from '../valid-until-rules'

const initial: OnboardingAdminActionState = {}

type KindOption = { key: string; label: string; enabled: boolean; templateId: string }

type EventRow = {
  id: string
  kind: string
  location: string
  address: string
  eventDate: string
  eventTime: string
  instructorUserId: string
  courierName: string
  courierPhone: string
  meetingMode: string
  examUrl: string
  applicantResponse: string
  outcome: string
  alsoTrial: boolean
  requestedDates: string[]
  requestedSubmissionId: string
  dueNotice: boolean
}

type InstructorOpt = { userId: string; label: string; phone: string }

type NoteRow = { id: string; body: string; authorUserId: string; createdAt: string }
type FollowUpRow = { id: string; tags: string[]; note: string; reminderStatus: string }
type CallRow = { id: string; callAt: string; done: boolean; dueNotice: boolean }
type MailRow = {
  id: string
  channel: string
  subject: string
  toEmail: string
  sentAt: string
}

type DocumentSlotRow = {
  kind: OnboardingDocumentKind
  mediaId: string
  validUntil: string
}

type StatusOption = { id: string; label: string }
type OpenStepRow = { statusId: string; label: string; isMain: boolean }
type TagOption = {
  id: string
  label: string
  color: string
  todo: boolean
  fade: boolean
}

type StatusFormEditorProps = {
  definitionId: string
  fields: FormFieldDef[]
  initialValues: Record<string, string>
}

type Props = {
  userId: string
  personName: string
  personEmail: string
  statusId: string
  statusOptions: StatusOption[]
  /** Main step + other open steps (main not listed twice). */
  openSteps: OpenStepRow[]
  tagOptions: TagOption[]
  /** Latest Forms answers for main/open status forms and event-type forms (server-built). */
  formAnswerBlocks: PersonFormAnswerBlock[]
  /** Current-status form editor when who-may-edit allows the viewer. */
  statusFormEditor: StatusFormEditorProps | null
  /** Required icons from statuses flagged waitsForRequiredIcons. */
  requiredIcons: RequiredIconRow[]
  requiredIconsApproved: number
  requiredIconsTotal: number
  events: EventRow[]
  notes: NoteRow[]
  followUps: FollowUpRow[]
  calls: CallRow[]
  mailLogs: MailRow[]
  documentSlots: DocumentSlotRow[]
  kindOptions: KindOption[]
  /** Our trainers (identity.trainer=true) for internal event assign. */
  instructors: InstructorOpt[]
  documentsEnabled: boolean
}


function requiredIconStateLabel(state: RequiredIconState): string {
  switch (state) {
    case 'empty':
      return 'Empty'
    case 'submitted':
      return 'Submitted'
    case 'approved':
      return 'Approved'
    default:
      return state
  }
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

function EventCard({
  userId,
  personName,
  personEmail,
  event,
  kindOptions,
  instructors,
}: {
  userId: string
  personName: string
  personEmail: string
  event?: EventRow
  kindOptions: KindOption[]
  instructors: InstructorOpt[]
}) {
  const router = useRouter()
  const isNew = !event
  const saveAction = isNew ? createOnboardingEventAction : updateOnboardingEventAction
  const [state, action, pending] = useActionState(saveAction, initial)
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteOnboardingEventAction,
    initial,
  )
  const [outcomeState, outcomeAction, outcomePending] = useActionState(
    setOnboardingEventOutcomeAction,
    initial,
  )
  const [fillState, fillAction, fillPending] = useActionState(
    fillOnboardingEventConfirmationAction,
    initial,
  )
  const [sendState, sendAction, sendPending] = useActionState(
    sendOnboardingEventConfirmationAction,
    initial,
  )
  const choices = event
    ? eventTypesForExistingCard(kindOptions, event.kind)
    : eventTypesForNewCard(kindOptions)
  const kindChoices =
    event && event.kind && !choices.some((row) => row.key === event.kind)
      ? [...choices, { key: event.kind, label: event.kind, enabled: false, templateId: '' }]
      : choices
  const choiceSignature = kindChoices.map((row) => `${row.key}:${row.enabled ? 1 : 0}`).join('|')
  const [kind, setKind] = useState(event?.kind ?? kindChoices[0]?.key ?? '')
  const [meetingMode, setMeetingMode] = useState(event?.meetingMode ?? 'onsite')
  const [applicantResponse, setApplicantResponse] = useState(event?.applicantResponse ?? '')
  const [alsoTrial, setAlsoTrial] = useState(event?.alsoTrial === true)
  const [dueNotice, setDueNotice] = useState(event?.dueNotice === true)
  const [outcome, setOutcome] = useState(event?.outcome ?? '')
  const [instructorUserId, setInstructorUserId] = useState(event?.instructorUserId ?? '')
  const [courierName, setCourierName] = useState(event?.courierName ?? '')
  const [courierPhone, setCourierPhone] = useState(event?.courierPhone ?? '')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [draftSubject, setDraftSubject] = useState('')
  const [draftBody, setDraftBody] = useState('')
  const [draftTemplateId, setDraftTemplateId] = useState('')
  const [draftToEmail, setDraftToEmail] = useState(personEmail)
  const [copyNote, setCopyNote] = useState('')

  useNotifySavedOnOk(state)
  useNotifySavedOnOk(deleteState)
  useNotifySavedOnOk(outcomeState)
  useNotifySavedOnOk(sendState)
  useEffect(() => {
    if (state.ok || deleteState.ok || outcomeState.ok || sendState.ok) router.refresh()
  }, [state.ok, deleteState.ok, outcomeState.ok, sendState.ok, router])

  useEffect(() => {
    const first = choiceSignature.split('|')[0]?.split(':')[0] ?? ''
    setKind(event?.kind || first)
    setMeetingMode(event?.meetingMode ?? 'onsite')
    setApplicantResponse(event?.applicantResponse ?? '')
    setAlsoTrial(event?.alsoTrial === true)
    setDueNotice(event?.dueNotice === true)
    setOutcome(event?.outcome ?? '')
    setInstructorUserId(event?.instructorUserId ?? '')
    setCourierName(event?.courierName ?? '')
    setCourierPhone(event?.courierPhone ?? '')
  }, [event, choiceSignature])

  useEffect(() => {
    if (!fillState.ok) return
    if (fillState.subject != null) setDraftSubject(fillState.subject)
    if (fillState.body != null) setDraftBody(fillState.body)
    if (fillState.templateId != null) setDraftTemplateId(fillState.templateId)
    if (fillState.toEmail != null) setDraftToEmail(fillState.toEmail)
    setConfirmOpen(true)
    setCopyNote('')
  }, [fillState])

  const formId = event ? `sf-onboarding-event-${event.id}` : 'sf-onboarding-event-new'
  const confirmFormId = event ? `sf-onboarding-event-confirm-${event.id}` : ''
  const busy = pending || deletePending || outcomePending || fillPending || sendPending
  const kindOutcomes = [...outcomesForEventKind(kind)]
  const kindTemplateId =
    kindChoices.find((row) => row.key === kind)?.templateId?.trim() ||
    kindOptions.find((row) => row.key === kind)?.templateId?.trim() ||
    ''

  return (
    <div className="page-settings-panel">
      <div className="page-settings-panel-head">
        <h3>{isNew ? 'New event' : `${event.kind} card`}</h3>
      </div>
      <div className="page-settings-panel-body">
        <form id={formId} action={action} className="sf-events-form-mosaic-form">
          <input type="hidden" name="userId" value={userId} />
          {event ? <input type="hidden" name="eventId" value={event.id} /> : null}
          <input type="hidden" name="personName" value={personName} />
          <input type="hidden" name="personEmail" value={personEmail} />
          <label className="settings-field">
            <span>Kind</span>
            <select
              name="kind"
              value={kind}
              disabled={busy}
              onChange={(e) => setKind(e.target.value)}
            >
              {kindChoices.length === 0 ? <option value="">No enabled event types</option> : null}
              {kindChoices.map((row) => (
                <option key={row.key} value={row.key}>
                  {row.label || row.key}
                  {row.enabled ? '' : ' (inactive)'}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>Location</span>
            <input
              type="text"
              name="location"
              defaultValue={event?.location ?? ''}
              disabled={busy}
            />
          </label>
          <label className="settings-field">
            <span>Address</span>
            <input
              type="text"
              name="address"
              defaultValue={event?.address ?? ''}
              disabled={busy}
            />
          </label>
          <label className="settings-field">
            <span>Date</span>
            <input
              type="date"
              name="eventDate"
              defaultValue={event?.eventDate ?? ''}
              disabled={busy}
            />
          </label>
          <label className="settings-field">
            <span>Time</span>
            <input
              type="time"
              name="eventTime"
              defaultValue={event?.eventTime ?? ''}
              disabled={busy}
            />
          </label>
          <label className="settings-field">
            <span>Our trainer (optional)</span>
            <select
              name="instructorUserId"
              value={instructorUserId}
              disabled={busy}
              onChange={(e) => {
                const next = e.target.value
                setInstructorUserId(next)
                if (next) {
                  setCourierName('')
                  setCourierPhone('')
                }
              }}
            >
              <option value="">External / none — use name &amp; phone below</option>
              {instructors.map((row) => (
                <option key={row.userId} value={row.userId}>
                  {row.label}
                  {row.phone ? ` · ${row.phone}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="settings-field">
            <span>External courier name</span>
            <input
              type="text"
              name="courierName"
              value={courierName}
              disabled={busy || Boolean(instructorUserId)}
              onChange={(e) => setCourierName(e.target.value)}
            />
          </label>
          <label className="settings-field">
            <span>External courier phone</span>
            <input
              type="text"
              name="courierPhone"
              value={courierPhone}
              disabled={busy || Boolean(instructorUserId)}
              onChange={(e) => setCourierPhone(e.target.value)}
            />
          </label>
          <p className="settings-hint">
            Our trainer syncs a calendar slot when the date is set. External stays on this card only.
          </p>
          <label className="settings-field">
            <span>Meeting mode</span>
            <select
              name="meetingMode"
              value={meetingMode}
              disabled={busy}
              onChange={(e) => setMeetingMode(e.target.value)}
            >
              <option value="onsite">Onsite</option>
              <option value="online">Online</option>
            </select>
          </label>
          <label className="settings-field">
            <span>Exam URL</span>
            <input
              type="url"
              name="examUrl"
              defaultValue={event?.examUrl ?? ''}
              disabled={busy}
            />
          </label>
          <label className="settings-field">
            <span>Applicant response</span>
            <select
              name="applicantResponse"
              value={applicantResponse}
              disabled={busy}
              onChange={(e) => setApplicantResponse(e.target.value)}
            >
              <option value="">—</option>
              <option value="attending">Attending</option>
            </select>
          </label>
          <label className="settings-field">
            <span>Requested dates</span>
            <textarea
              name="requestedDates"
              defaultValue={(event?.requestedDates ?? []).join('\n')}
              disabled={busy}
              rows={2}
            />
          </label>
          <label className="settings-field">
            <span>Requested submission id</span>
            <input
              type="text"
              name="requestedSubmissionId"
              defaultValue={event?.requestedSubmissionId ?? ''}
              disabled={busy}
            />
          </label>
          <label className="settings-field settings-flag">
            <span>Also trial</span>
            <input
              type="checkbox"
              name="alsoTrial"
              value="1"
              checked={alsoTrial}
              disabled={busy}
              onChange={(e) => setAlsoTrial(e.target.checked)}
            />
          </label>
          <label className="settings-field settings-flag">
            <span>Due notice</span>
            <input
              type="checkbox"
              name="dueNotice"
              value="1"
              checked={dueNotice}
              disabled={busy}
              onChange={(e) => setDueNotice(e.target.checked)}
            />
          </label>
        </form>
        <Feedback state={state} />
        <Feedback state={deleteState} />
        <div className="page-settings-actions admin-action-row">
          {event ? (
            <form action={deleteAction}>
              <input type="hidden" name="eventId" value={event.id} />
              <input type="hidden" name="userId" value={userId} />
              <button
                type="submit"
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                disabled={busy}
              >
                {deletePending ? 'Deleting…' : 'Delete'}
              </button>
            </form>
          ) : null}
          <button
            type="submit"
            form={formId}
            className="gantry-toolbar-btn gantry-toolbar-btn-save"
            disabled={busy || !kind}
          >
            {pending ? 'Saving…' : isNew ? 'Create event' : 'Save event'}
          </button>
        </div>

        {event ? (
          <form action={outcomeAction} className="admin-control-row">
            <input type="hidden" name="eventId" value={event.id} />
            <label className="settings-field">
              <span className="sr-only">Outcome</span>
              <select
                name="outcome"
                value={outcome}
                disabled={busy}
                onChange={(e) => setOutcome(e.target.value)}
              >
                <option value="">Outcome…</option>
                {kindOutcomes.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              className="gantry-toolbar-btn gantry-toolbar-btn-muted"
              disabled={busy || !outcome}
            >
              {outcomePending ? 'Setting…' : 'Set outcome'}
            </button>
            <Feedback state={outcomeState} />
          </form>
        ) : null}

        {event ? (
          <div className="admin-settings-mosaic-section">
            <div className="admin-control-row">
              <button
                type="button"
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                disabled={busy || !kindTemplateId}
                title={
                  kindTemplateId
                    ? 'Fill confirmation from the event type template'
                    : 'This event type has no confirmation template'
                }
                onClick={() => {
                  const form = document.getElementById(formId) as HTMLFormElement | null
                  if (!form) return
                  fillAction(new FormData(form))
                }}
              >
                {fillPending ? 'Filling…' : confirmOpen ? 'Refill confirmation' : 'Confirmation'}
              </button>
            </div>
            <Feedback state={fillState} />
            {!kindTemplateId ? (
              <p className="settings-hint">This event type has no confirmation template.</p>
            ) : null}

            {confirmOpen ? (
              <form
                id={confirmFormId}
                action={sendAction}
                className="sf-events-form-mosaic-form"
              >
                <input type="hidden" name="userId" value={userId} />
                <input type="hidden" name="kind" value={kind} />
                <input type="hidden" name="templateId" value={draftTemplateId || kindTemplateId} />
                <input type="hidden" name="toEmail" value={draftToEmail || personEmail} />
                <input type="hidden" name="personName" value={personName} />
                <label className="settings-field">
                  <span>Confirmation subject</span>
                  <input
                    type="text"
                    name="subject"
                    value={draftSubject}
                    disabled={busy}
                    onChange={(e) => setDraftSubject(e.target.value)}
                  />
                </label>
                <label className="settings-field">
                  <span>Confirmation body</span>
                  <textarea
                    name="body"
                    rows={8}
                    value={draftBody}
                    disabled={busy}
                    onChange={(e) => setDraftBody(e.target.value)}
                  />
                </label>
                <div className="page-settings-actions admin-action-row">
                  <button
                    type="button"
                    className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                    disabled={busy}
                    onClick={async () => {
                      const text = formatConfirmationClipboard(draftSubject, draftBody)
                      try {
                        await navigator.clipboard.writeText(text)
                        setCopyNote('Copied.')
                      } catch {
                        setCopyNote('Could not copy.')
                      }
                    }}
                  >
                    Copy
                  </button>
                  <button
                    type="submit"
                    className="gantry-toolbar-btn gantry-toolbar-btn-save"
                    disabled={busy || !(draftTemplateId || kindTemplateId)}
                  >
                    {sendPending ? 'Sending…' : 'Send'}
                  </button>
                </div>
                {copyNote ? (
                  <p className="admin-inline-ok" role="status">
                    {copyNote}
                  </p>
                ) : null}
                <Feedback state={sendState} />
              </form>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function slotValue(
  slots: DocumentSlotRow[],
  kind: OnboardingDocumentKind,
): { mediaId: string; validUntil: string } {
  const row = slots.find((s) => s.kind === kind)
  return { mediaId: row?.mediaId ?? '', validUntil: row?.validUntil ?? '' }
}

function ValidUntilPanel({
  userId,
  documentSlots,
}: {
  userId: string
  documentSlots: DocumentSlotRow[]
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(saveOnboardingValidUntilAction, initial)
  const licence = slotValue(documentSlots, 'driving_licence')
  const health = slotValue(documentSlots, 'health_booklet')
  const contract = slotValue(documentSlots, 'contract')
  const [drivingLicenceValidUntil, setDrivingLicenceValidUntil] = useState(licence.validUntil)
  const [healthBookletValidUntil, setHealthBookletValidUntil] = useState(health.validUntil)
  const [contractValidUntil, setContractValidUntil] = useState(contract.validUntil)

  useNotifySavedOnOk(state)
  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, router])

  useEffect(() => {
    setDrivingLicenceValidUntil(slotValue(documentSlots, 'driving_licence').validUntil)
    setHealthBookletValidUntil(slotValue(documentSlots, 'health_booklet').validUntil)
    setContractValidUntil(slotValue(documentSlots, 'contract').validUntil)
  }, [documentSlots])

  const formKey = [
    licence.validUntil,
    health.validUntil,
    contract.validUntil,
    licence.mediaId,
    health.mediaId,
    contract.mediaId,
  ].join('|')

  const hintFor = (value: string) => {
    const stateLabel = validUntilState(value)
    if (stateLabel === 'missing') return 'Missing (not expired)'
    if (stateLabel === 'expired') return 'Expired'
    return 'Valid'
  }

  return (
    <div className="page-settings-panel page-settings-panel-wide">
      <div className="page-settings-panel-head">
        <h3>Valid-until</h3>
      </div>
      <div className="page-settings-panel-body">
        <p className="settings-hint">
          Dates on the person for driving licence, health booklet, and contract. Empty is missing,
          not expired. Answers stay in Forms; a file is a Media id.
        </p>
        <form
          key={formKey}
          id="sf-onboarding-valid-until"
          action={action}
          className="sf-events-form-mosaic-form"
        >
          <input type="hidden" name="userId" value={userId} />
          <input type="hidden" name="drivingLicenceMediaId" value={licence.mediaId} />
          <input type="hidden" name="healthBookletMediaId" value={health.mediaId} />
          <input type="hidden" name="contractMediaId" value={contract.mediaId} />
          {ONBOARDING_DOCUMENT_KINDS.map((kind) => {
            const name =
              kind === 'driving_licence'
                ? 'drivingLicenceValidUntil'
                : kind === 'health_booklet'
                  ? 'healthBookletValidUntil'
                  : 'contractValidUntil'
            const value =
              kind === 'driving_licence'
                ? drivingLicenceValidUntil
                : kind === 'health_booklet'
                  ? healthBookletValidUntil
                  : contractValidUntil
            const setValue =
              kind === 'driving_licence'
                ? setDrivingLicenceValidUntil
                : kind === 'health_booklet'
                  ? setHealthBookletValidUntil
                  : setContractValidUntil
            return (
              <label key={kind} className="settings-field">
                <span>{ONBOARDING_DOCUMENT_KIND_LABELS[kind]}</span>
                <input
                  type="date"
                  name={name}
                  value={value}
                  disabled={pending}
                  onChange={(e) => setValue(e.target.value)}
                />
                <span className="settings-hint">{hintFor(value)}</span>
                {kind === 'contract' && contract.mediaId ? (
                  <span className="settings-hint">Media id {contract.mediaId}</span>
                ) : null}
              </label>
            )
          })}
        </form>
        <Feedback state={state} />
        <div className="page-settings-actions admin-action-row">
          <button
            type="submit"
            form="sf-onboarding-valid-until"
            className="gantry-toolbar-btn gantry-toolbar-btn-save"
            disabled={pending}
          >
            {pending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}

function PersonStatusPanel({
  userId,
  statusId,
  statusOptions,
}: {
  userId: string
  statusId: string
  statusOptions: StatusOption[]
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(updateOnboardingPersonStatusAction, initial)
  const [selected, setSelected] = useState(statusId)

  useNotifySavedOnOk(state)
  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, router])
  useEffect(() => {
    setSelected(statusId)
  }, [statusId])

  return (
    <div className="page-settings-panel" key={`status-${statusId}`}>
      <div className="page-settings-panel-head">
        <h3>Main status</h3>
      </div>
      <div className="page-settings-panel-body">
        <form id="sf-onboarding-person-status" action={action}>
          <input type="hidden" name="userId" value={userId} />
          <label className="settings-field">
            <span>Status</span>
            <select
              name="statusId"
              value={selected}
              disabled={pending}
              onChange={(e) => setSelected(e.target.value)}
            >
              <option value="">Select…</option>
              {statusOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
            <span className="settings-hint">
              Moving onto a completed status for an event type sets that open event’s outcome to
              passed.
            </span>
          </label>
        </form>
        <Feedback state={state} />
        <div className="page-settings-actions admin-action-row">
          <button
            type="submit"
            form="sf-onboarding-person-status"
            className="gantry-toolbar-btn gantry-toolbar-btn-save"
            disabled={pending}
          >
            {pending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}

function RequiredIconsPanel({
  userId,
  requiredIcons,
  requiredIconsApproved,
  requiredIconsTotal,
}: {
  userId: string
  requiredIcons: RequiredIconRow[]
  requiredIconsApproved: number
  requiredIconsTotal: number
}) {
  const router = useRouter()
  const [approveState, approveAction, approvePending] = useActionState(
    approveOnboardingRequiredIconAction,
    initial,
  )
  const [clearState, clearAction, clearPending] = useActionState(
    clearOnboardingRequiredIconAction,
    initial,
  )

  useNotifySavedOnOk(approveState)
  useNotifySavedOnOk(clearState)
  useEffect(() => {
    if (approveState.ok || clearState.ok) router.refresh()
  }, [approveState.ok, clearState.ok, router])

  if (requiredIcons.length === 0) return null

  const busy = approvePending || clearPending
  const feedback = approveState.error
    ? approveState
    : clearState.error
      ? clearState
      : approveState.ok
        ? approveState
        : clearState

  return (
    <div className="page-settings-panel page-settings-panel-wide">
      <div className="page-settings-panel-head">
        <h3>Required icons</h3>
      </div>
      <div className="page-settings-panel-body">
        <p className="settings-hint">
          {requiredIconsApproved} of {requiredIconsTotal} approved. Forms owns the value;
          Onboarding stores the approval mark only.
        </p>
        <ul className="sf-ads-entity-list">
          {requiredIcons.map((icon) => (
            <li key={icon.fieldKey} className="admin-control-row">
              <strong>{icon.fieldKey}</strong>
              <span>{requiredIconStateLabel(icon.state)}</span>
              {icon.state === 'submitted' ? (
                <form action={approveAction}>
                  <input type="hidden" name="userId" value={userId} />
                  <input type="hidden" name="fieldKey" value={icon.fieldKey} />
                  <input type="hidden" name="formDefinitionId" value={icon.formDefinitionId} />
                  <button
                    type="submit"
                    className="gantry-toolbar-btn gantry-toolbar-btn-save"
                    disabled={busy}
                  >
                    Approve
                  </button>
                </form>
              ) : null}
              {icon.state === 'approved' ? (
                <form action={clearAction}>
                  <input type="hidden" name="userId" value={userId} />
                  <input type="hidden" name="fieldKey" value={icon.fieldKey} />
                  <button
                    type="submit"
                    className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                    disabled={busy}
                  >
                    Clear
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
        <Feedback state={feedback} />
      </div>
    </div>
  )
}

export function PersonManager({
  userId,
  personName,
  personEmail,
  statusId,
  statusOptions,
  openSteps,
  tagOptions,
  formAnswerBlocks,
  statusFormEditor,
  requiredIcons,
  requiredIconsApproved,
  requiredIconsTotal,
  events,
  notes,
  followUps,
  calls,
  mailLogs,
  documentSlots,
  kindOptions,
  instructors,
  documentsEnabled,
}: Props) {
  const router = useRouter()
  const [noteState, noteAction, notePending] = useActionState(createOnboardingNoteAction, initial)
  const [followState, followAction, followPending] = useActionState(
    saveOnboardingFollowUpAction,
    initial,
  )
  const [callState, callAction, callPending] = useActionState(createOnboardingCallAction, initial)
  const [addEventOpen, setAddEventOpen] = useState(false)
  const [reminderStatus, setReminderStatus] = useState(followUps[0]?.reminderStatus ?? 'open')
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(followUps[0]?.tags ?? [])
  const [callDone, setCallDone] = useState(false)
  const [callDue, setCallDue] = useState(false)

  useNotifySavedOnOk(noteState)
  useNotifySavedOnOk(followState)
  useNotifySavedOnOk(callState)
  useEffect(() => {
    if (noteState.ok || followState.ok || callState.ok) {
      setAddEventOpen(false)
      router.refresh()
    }
  }, [noteState.ok, followState.ok, callState.ok, router])

  useEffect(() => {
    setReminderStatus(followUps[0]?.reminderStatus ?? 'open')
    setSelectedTagIds(followUps[0]?.tags ?? [])
  }, [followUps])

  return (
    <div className="sf-onboarding-person">
      <div className="admin-settings-mosaic">
        <PersonStatusPanel
          userId={userId}
          statusId={statusId}
          statusOptions={statusOptions}
        />
        <ValidUntilPanel userId={userId} documentSlots={documentSlots} />
        <OnboardingCompanyContractSendPanel
          userId={userId}
          personName={personName}
          personEmail={personEmail}
          documentsEnabled={documentsEnabled}
          contractMediaId={slotValue(documentSlots, 'contract').mediaId}
          contractValidUntil={slotValue(documentSlots, 'contract').validUntil}
          initialAddress={
            events.find((event) => event.address.trim())?.address ?? ''
          }
        />

        {openSteps.length > 0 ? (
          <div className="page-settings-panel">
            <div className="page-settings-panel-head">
              <h3>Open steps</h3>
            </div>
            <div className="page-settings-panel-body">
              <ul className="settings-hint">
                {openSteps.map((step) => (
                  <li key={step.statusId}>
                    <strong>{step.label}</strong>
                    {step.isMain ? ' · main step' : ' · open'}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}

        <RequiredIconsPanel
          userId={userId}
          requiredIcons={requiredIcons}
          requiredIconsApproved={requiredIconsApproved}
          requiredIconsTotal={requiredIconsTotal}
        />

        {formAnswerBlocks.length > 0 || statusFormEditor ? (
          <div className="page-settings-panel page-settings-panel-wide">
            <div className="page-settings-panel-head">
              <h3>Forms answers</h3>
            </div>
            <div className="page-settings-panel-body">
              {formAnswerBlocks.map((block) => (
                <div key={block.key} className="admin-settings-mosaic-section">
                  <p className="settings-hint">
                    <strong>
                      {block.source === 'status'
                        ? block.isMainStep
                          ? 'Main step'
                          : 'Open step'
                        : 'Event type'}
                      {': '}
                      {block.sourceLabel}
                    </strong>
                    {' · '}
                    {block.definitionLabel}
                  </p>
                  {block.fields.length === 0 ? (
                    <p className="settings-hint">No fields on this form.</p>
                  ) : (
                    <ul className="settings-hint">
                      {block.fields.map((field) => (
                        <li key={`${block.key}:${field.name}`}>
                          <strong>{field.label}</strong>
                          {': '}
                          {field.state === 'filled' ? (
                            <>
                              filled
                              {field.value ? ` — ${field.value}` : ''}
                            </>
                          ) : (
                            'missing'
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {block.isMainStep && statusFormEditor ? (
                    <div className="admin-settings-mosaic-section">
                      <OnboardingStatusFormEditor
                        definitionId={statusFormEditor.definitionId}
                        fields={statusFormEditor.fields}
                        initialValues={statusFormEditor.initialValues}
                        subjectUserId={userId}
                        submitLabel="Save form"
                      />
                    </div>
                  ) : null}
                </div>
              ))}
              {!formAnswerBlocks.some((block) => block.isMainStep) && statusFormEditor ? (
                <div className="admin-settings-mosaic-section">
                  <OnboardingStatusFormEditor
                    definitionId={statusFormEditor.definitionId}
                    fields={statusFormEditor.fields}
                    initialValues={statusFormEditor.initialValues}
                    subjectUserId={userId}
                    submitLabel="Save form"
                  />
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="page-settings-panel page-settings-panel-wide">
          <div className="page-settings-panel-head">
            <h3>Events</h3>
            <button
              type="button"
              className={`gantry-toolbar-btn${addEventOpen ? ' gantry-toolbar-btn-muted' : ' gantry-toolbar-btn-save'}`}
              onClick={() => setAddEventOpen((v) => !v)}
            >
              {addEventOpen ? 'Close' : 'Add event +'}
            </button>
          </div>
          <div className="page-settings-panel-body">
            {addEventOpen ? (
              <EventCard
                userId={userId}
                personName={personName}
                personEmail={personEmail}
                kindOptions={kindOptions}
                instructors={instructors}
              />
            ) : null}
            {events.length === 0 && !addEventOpen ? (
              <p className="settings-hint">No events yet.</p>
            ) : null}
            {events.map((event) => (
              <EventCard
                key={event.id}
                userId={userId}
                personName={personName}
                personEmail={personEmail}
                event={event}
                kindOptions={kindOptions}
                instructors={instructors}
              />
            ))}
          </div>
        </div>

        <div className="page-settings-panel">
          <div className="page-settings-panel-head">
            <h3>Notes</h3>
          </div>
          <div className="page-settings-panel-body">
            <ul className="settings-hint">
              {notes.map((n) => (
                <li key={n.id}>
                  <time dateTime={n.createdAt}>{n.createdAt}</time>
                  {' — '}
                  {n.body}
                </li>
              ))}
            </ul>
            <form action={noteAction}>
              <input type="hidden" name="userId" value={userId} />
              <label className="settings-field">
                <span>New note</span>
                <textarea name="body" required disabled={notePending} rows={3} />
              </label>
              <Feedback state={noteState} />
              <div className="page-settings-actions admin-action-row">
                <button
                  type="submit"
                  className="gantry-toolbar-btn gantry-toolbar-btn-save"
                  disabled={notePending}
                >
                  {notePending ? 'Saving…' : 'Add note'}
                </button>
              </div>
            </form>
          </div>
        </div>

        <div className="page-settings-panel">
          <div className="page-settings-panel-head">
            <h3>Follow-up</h3>
          </div>
          <div className="page-settings-panel-body">
            <form
              action={followAction}
              key={`${followUps[0]?.id ?? 'new-follow'}:${(followUps[0]?.tags ?? []).join(',')}`}
            >
              <input type="hidden" name="userId" value={userId} />
              {followUps[0] ? <input type="hidden" name="id" value={followUps[0].id} /> : null}
              <fieldset className="settings-field" disabled={followPending}>
                <legend>Tags</legend>
                <span className="settings-hint">
                  Catalog marks only — they do not change status. Manage the list under Settings.
                </span>
                {tagOptions.length === 0 ? (
                  <p className="settings-hint">No tags yet. Add them under Onboarding settings.</p>
                ) : (
                  <ul className="admin-inline-actions">
                    {tagOptions.map((tag) => {
                      const checked = selectedTagIds.includes(tag.id)
                      return (
                        <li key={tag.id} className="settings-field settings-flag">
                          <label>
                            <input
                              type="checkbox"
                              name="tagIds"
                              value={tag.id}
                              checked={checked}
                              disabled={followPending}
                              onChange={() => {
                                if (checked) {
                                  setSelectedTagIds((prev) => prev.filter((id) => id !== tag.id))
                                } else {
                                  setSelectedTagIds((prev) => [...prev, tag.id])
                                }
                              }}
                            />
                            <input
                              type="color"
                              className="gantry-color-swatch"
                              value={/^#[0-9a-fA-F]{6}$/.test(tag.color.trim()) ? tag.color.trim() : '#64748b'}
                              disabled
                              tabIndex={-1}
                              aria-hidden
                              title={tag.fade ? `${tag.label} (fade)` : tag.label}
                            />
                            <span>
                              {tag.label}
                              {tag.todo ? ' (to-do)' : ''}
                              {tag.fade ? ' (fade)' : ''}
                            </span>
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </fieldset>
              <label className="settings-field">
                <span>Short note</span>
                <input
                  type="text"
                  name="note"
                  defaultValue={followUps[0]?.note ?? ''}
                  disabled={followPending}
                />
              </label>
              <label className="settings-field">
                <span>Reminder status</span>
                <select
                  name="reminderStatus"
                  value={reminderStatus}
                  disabled={followPending}
                  onChange={(e) => setReminderStatus(e.target.value)}
                >
                  <option value="open">open</option>
                  <option value="sent">sent</option>
                  <option value="done">done</option>
                </select>
              </label>
              <Feedback state={followState} />
              <div className="page-settings-actions admin-action-row">
                <button
                  type="submit"
                  className="gantry-toolbar-btn gantry-toolbar-btn-save"
                  disabled={followPending}
                >
                  {followPending ? 'Saving…' : 'Save follow-up'}
                </button>
              </div>
            </form>
          </div>
        </div>

        <div className="page-settings-panel">
          <div className="page-settings-panel-head">
            <h3>Calls</h3>
          </div>
          <div className="page-settings-panel-body">
            <ul className="sf-ads-entity-list">
              {calls.map((c) => (
                <li key={c.id} className="admin-control-row">
                  <span>
                    {c.callAt || 'unscheduled'}
                    {c.done ? ' · done' : ''}
                    {c.dueNotice ? ' · due notice' : ''}
                  </span>
                  <CallDoneForm userId={userId} call={c} />
                </li>
              ))}
            </ul>
            <form action={callAction}>
              <input type="hidden" name="userId" value={userId} />
              <label className="settings-field">
                <span>Call at</span>
                <input type="datetime-local" name="callAt" disabled={callPending} />
              </label>
              <label className="settings-field settings-flag">
                <span>Done</span>
                <input
                  type="checkbox"
                  name="done"
                  value="1"
                  checked={callDone}
                  disabled={callPending}
                  onChange={(e) => setCallDone(e.target.checked)}
                />
              </label>
              <label className="settings-field settings-flag">
                <span>Due notice</span>
                <input
                  type="checkbox"
                  name="dueNotice"
                  value="1"
                  checked={callDue}
                  disabled={callPending}
                  onChange={(e) => setCallDue(e.target.checked)}
                />
              </label>
              <Feedback state={callState} />
              <div className="page-settings-actions admin-action-row">
                <button
                  type="submit"
                  className="gantry-toolbar-btn gantry-toolbar-btn-save"
                  disabled={callPending}
                >
                  {callPending ? 'Saving…' : 'Log call'}
                </button>
              </div>
            </form>
          </div>
        </div>

        <div className="page-settings-panel">
          <div className="page-settings-panel-head">
            <h3>Mail log</h3>
          </div>
          <div className="page-settings-panel-body">
            {mailLogs.length === 0 ? (
              <p className="settings-hint">No mail logged yet.</p>
            ) : (
              <ul className="settings-hint">
                {mailLogs.map((m) => (
                  <li key={m.id}>
                    <strong>{m.channel}</strong> — {m.subject} → {m.toEmail}
                    <div>
                      <time dateTime={m.sentAt}>{m.sentAt}</time>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function CallDoneForm({ userId, call }: { userId: string; call: CallRow }) {
  const router = useRouter()
  const [state, action, pending] = useActionState(updateOnboardingCallAction, initial)
  useNotifySavedOnOk(state)
  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, router])
  if (call.done) return null
  return (
    <form action={action}>
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="callId" value={call.id} />
      <input type="hidden" name="done" value="1" />
      <button type="submit" className="gantry-toolbar-btn gantry-toolbar-btn-muted" disabled={pending}>
        Mark done
      </button>
    </form>
  )
}
