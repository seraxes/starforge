'use client'

import React, {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useMemo,
  useState,
  useTransition,
} from 'react'
import { useRouter } from 'next/navigation'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

import { useNotifySavedOnOk } from '@/app/(frontend)/admin/admin-toast'
import { AdminConfirmDialog } from '@/components/admin/AdminConfirmDialog'

import {
  addOnboardingStatusUnlockAction,
  createOnboardingStatusAction,
  deleteOnboardingStatusAction,
  removeOnboardingStatusUnlockAction,
  reorderOnboardingStatusesAction,
  updateOnboardingStatusAction,
  type OnboardingAdminActionState,
} from '../actions'
import {
  ONBOARDING_FORM_EDITOR_AUDIENCES,
  type OnboardingFormEditorAudience,
} from '../status-form-edit-rules'
import { ONBOARDING_STATUS_PHASES, type OnboardingStatusPhase } from '../status-rules'
import { EmailTemplateEditLink } from './email-template-edit-dialog'
import {
  FormDefinitionCreateButton,
  FormDefinitionEditLink,
} from './form-definition-edit-dialog'

const initial: OnboardingAdminActionState = {}

type FormOption = { id: string; label: string }
type TemplateOption = { id: string; label: string }

type UnlockRow = {
  id: string
  fromStatusId: string
  toStatusId: string
}

type StatusRow = {
  id: string
  key: string
  name: string
  phase: OnboardingStatusPhase
  displayLabel: string
  actionChip: string
  nextStepMessage: string
  pageId: string
  bookable: boolean
  formDefinitionId: string
  whoMayEdit: OnboardingFormEditorAudience
  requiredFieldKeys: string[]
  stepColor: string
  waitsForRequiredIcons: boolean
  reminderTemplateId: string
  sortOrder: number
  updatedAt: string
}

function normalizeColor(raw: string): string {
  const value = raw.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(value)) return value
  return '#64748b'
}

function whoMayEditLabel(value: OnboardingFormEditorAudience): string {
  switch (value) {
    case 'driver':
      return 'Driver'
    case 'manager':
      return 'Manager'
    case 'both':
      return 'Driver and manager'
    default:
      return value
  }
}

type Props = {
  statuses: StatusRow[]
  formOptions: FormOption[]
  templateOptions: TemplateOption[]
  unlocks: UnlockRow[]
}

function statusOptionLabel(row: StatusRow): string {
  return row.displayLabel || row.name || row.key || row.id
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

function withCurrentOption(options: FormOption[], currentId: string): FormOption[] {
  const id = currentId.trim()
  if (!id) return options
  if (options.some((opt) => opt.id === id)) return options
  return [...options, { id, label: `${id} (missing)` }]
}

function phaseLabel(phase: OnboardingStatusPhase): string {
  switch (phase) {
    case 'recruiting':
      return 'Recruiting'
    case 'declined':
      return 'Declined'
    case 'inactive':
      return 'Inactive'
    case 'active':
      return 'Active (bookable)'
    case 'banned':
      return 'Banned'
    default:
      return phase
  }
}

function StatusFields({
  row,
  formOptions,
  templateOptions,
  pending,
}: {
  row?: StatusRow
  formOptions: FormOption[]
  templateOptions: TemplateOption[]
  pending: boolean
}) {
  const [name, setName] = useState(row?.name ?? '')
  const [key, setKey] = useState(row?.key ?? '')
  const [phase, setPhase] = useState<OnboardingStatusPhase>(row?.phase ?? 'recruiting')
  const [displayLabel, setDisplayLabel] = useState(row?.displayLabel ?? '')
  const [actionChip, setActionChip] = useState(row?.actionChip ?? '')
  const [nextStepMessage, setNextStepMessage] = useState(row?.nextStepMessage ?? '')
  const [pageId, setPageId] = useState(row?.pageId ?? '')
  const [formDefinitionId, setFormDefinitionId] = useState(row?.formDefinitionId ?? '')
  const [whoMayEdit, setWhoMayEdit] = useState<OnboardingFormEditorAudience>(
    row?.whoMayEdit ?? 'both',
  )
  const [requiredFieldKeys, setRequiredFieldKeys] = useState(
    (row?.requiredFieldKeys ?? []).join('\n'),
  )
  const [stepColor, setStepColor] = useState(row?.stepColor ?? '')
  const [waitsForRequiredIcons, setWaitsForRequiredIcons] = useState(
    row?.waitsForRequiredIcons ?? false,
  )
  const [reminderTemplateId, setReminderTemplateId] = useState(row?.reminderTemplateId ?? '')
  const formChoices = withCurrentOption(formOptions, formDefinitionId)
  const formDeepLinkId = formDefinitionId.trim()
  const reminderChoices = withCurrentOption(templateOptions, reminderTemplateId)
  const reminderDeepLinkId = phase === 'recruiting' ? reminderTemplateId.trim() : ''
  const statusId = row?.id?.trim() ?? ''

  useEffect(() => {
    setName(row?.name ?? '')
    setKey(row?.key ?? '')
    setPhase(row?.phase ?? 'recruiting')
    setDisplayLabel(row?.displayLabel ?? '')
    setActionChip(row?.actionChip ?? '')
    setNextStepMessage(row?.nextStepMessage ?? '')
    setPageId(row?.pageId ?? '')
    setFormDefinitionId(row?.formDefinitionId ?? '')
    setWhoMayEdit(row?.whoMayEdit ?? 'both')
    setRequiredFieldKeys((row?.requiredFieldKeys ?? []).join('\n'))
    setStepColor(row?.stepColor ?? '')
    setWaitsForRequiredIcons(row?.waitsForRequiredIcons ?? false)
    setReminderTemplateId(row?.reminderTemplateId ?? '')
  }, [row])

  useEffect(() => {
    if (phase !== 'recruiting' && reminderTemplateId) {
      setReminderTemplateId('')
    }
  }, [phase, reminderTemplateId])

  return (
    <fieldset className="settings-fieldset sf-events-form-section sf-events-form-section-wide">
      <legend>Status</legend>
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
        <span className="settings-hint">
          Adding a status with a name is enough for later pickers to list it.
        </span>
      </label>
      <label className="settings-field">
        <span>Display label</span>
        <input
          type="text"
          name="displayLabel"
          value={displayLabel}
          disabled={pending}
          autoComplete="off"
          placeholder="Shown on the people list"
          onChange={(e) => setDisplayLabel(e.target.value)}
        />
        <span className="settings-hint">Shown on the people / driver list. Blank → uses Name.</span>
      </label>
      <label className="settings-field">
        <span>Key</span>
        <input
          type="text"
          name="key"
          value={key}
          disabled={pending}
          autoComplete="off"
          placeholder="active"
          onChange={(e) => setKey(e.target.value)}
        />
        <span className="settings-hint">Leave blank on create to build it from the name.</span>
      </label>
      <label className="settings-field">
        <span>Phase</span>
        <select
          name="phase"
          value={phase}
          disabled={pending}
          onChange={(e) => setPhase(e.target.value as OnboardingStatusPhase)}
        >
          {ONBOARDING_STATUS_PHASES.map((p) => (
            <option key={p} value={p}>
              {phaseLabel(p)}
            </option>
          ))}
        </select>
        <span className="settings-hint">Active phase is bookable. No Joomla group ids.</span>
      </label>
      <label className="settings-field">
        <span>Action chip</span>
        <input
          type="text"
          name="actionChip"
          value={actionChip}
          disabled={pending}
          autoComplete="off"
          placeholder="Short action text"
          onChange={(e) => setActionChip(e.target.value)}
        />
      </label>
      <label className="settings-field">
        <span>Next-step message</span>
        <textarea
          name="nextStepMessage"
          value={nextStepMessage}
          disabled={pending}
          rows={3}
          placeholder="Instruction shown for this status"
          onChange={(e) => setNextStepMessage(e.target.value)}
        />
      </label>
      <label className="settings-field">
        <span>Explanation page id</span>
        <input
          type="text"
          name="pageId"
          value={pageId}
          disabled={pending}
          placeholder="Optional Pages page id"
          autoComplete="off"
          onChange={(e) => setPageId(e.target.value)}
        />
        <span className="settings-hint">
          Optional page above the driver-home particle. Pages owns the article; Onboarding stores
          the id only (plain text). Leave blank for none.
        </span>
      </label>
      <label className="settings-field">
        <span>Forms definition</span>
        {formOptions.length > 0 || formDefinitionId ? (
          <select
            name="formDefinitionId"
            value={formDefinitionId}
            disabled={pending}
            onChange={(e) => setFormDefinitionId(e.target.value)}
          >
            <option value="">None</option>
            {formChoices.map((form) => (
              <option key={form.id} value={form.id}>
                {form.label}
              </option>
            ))}
          </select>
        ) : (
          <input
            type="text"
            name="formDefinitionId"
            value={formDefinitionId}
            disabled={pending}
            placeholder="Optional Forms definition id"
            autoComplete="off"
            onChange={(e) => setFormDefinitionId(e.target.value)}
          />
        )}
        <span className="settings-hint">
          Optional intake for this step. Banned and similar statuses may have none.{' '}
          {formDeepLinkId ? (
            <FormDefinitionEditLink formId={formDeepLinkId} />
          ) : statusId ? (
            <FormDefinitionCreateButton
              statusId={statusId}
              statusName={name || row?.name || row?.key || 'Status'}
              onCreated={(id) => setFormDefinitionId(id)}
            />
          ) : null}
        </span>
      </label>
      <label className="settings-field">
        <span>Who may edit</span>
        <select
          name="whoMayEdit"
          value={whoMayEdit}
          disabled={pending}
          onChange={(e) => setWhoMayEdit(e.target.value as OnboardingFormEditorAudience)}
        >
          {ONBOARDING_FORM_EDITOR_AUDIENCES.map((value) => (
            <option key={value} value={value}>
              {whoMayEditLabel(value)}
            </option>
          ))}
        </select>
        <span className="settings-hint">
          Driver, manager, or both. Default both. App admin and Onboarding edit still bypass.
          Answers stay in Forms.
        </span>
      </label>
      <label className="settings-field">
        <span>Required field keys</span>
        <textarea
          name="requiredFieldKeys"
          value={requiredFieldKeys}
          disabled={pending}
          rows={3}
          placeholder={'licence\nhealth_booklet\ntax_number'}
          onChange={(e) => setRequiredFieldKeys(e.target.value)}
        />
        <span className="settings-hint">
          Forms field names that count as required icons. One per line or comma-separated. Answers
          stay in Forms; Onboarding stores the keys only.
        </span>
      </label>
      <label className="settings-field">
        <span>Step colour</span>
        <div className="admin-control-row">
          <input
            type="color"
            value={normalizeColor(stepColor || '#64748b')}
            disabled={pending}
            onChange={(e) => setStepColor(e.target.value)}
            aria-label="Step colour"
          />
          <input
            type="text"
            name="stepColor"
            value={stepColor}
            disabled={pending}
            autoComplete="off"
            placeholder="#2563eb or empty"
            onChange={(e) => setStepColor(e.target.value)}
          />
        </div>
        <span className="settings-hint">
          Shown beside the current step on the driver home. Same kind of value as a staff tag
          colour. Empty is allowed.
        </span>
      </label>
      <label className="settings-field settings-flag">
        <input
          type="checkbox"
          name="waitsForRequiredIcons"
          value="1"
          checked={waitsForRequiredIcons}
          disabled={pending}
          onChange={(e) => setWaitsForRequiredIcons(e.target.checked)}
        />
        <span>Wait for required icons</span>
      </label>
      <p className="settings-hint">
        When checked, this status cannot become the main step until every listed icon is approved.
      </p>
      {phase === 'recruiting' ? (
        <label className="settings-field">
          <span>Reminder email template</span>
          <select
            name="reminderTemplateId"
            value={reminderTemplateId}
            disabled={pending}
            onChange={(e) => setReminderTemplateId(e.target.value)}
          >
            <option value="">None</option>
            {reminderChoices.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.label}
              </option>
            ))}
          </select>
          <span className="settings-hint">
            Recruiting only. Subject and body stay in Email Manager. Empty clears the binding.{' '}
            <EmailTemplateEditLink templateId={reminderDeepLinkId} />
          </span>
        </label>
      ) : (
        <input type="hidden" name="reminderTemplateId" value="" />
      )}
    </fieldset>
  )
}

function AddStatusPanel({
  formOptions,
  templateOptions,
}: {
  formOptions: FormOption[]
  templateOptions: TemplateOption[]
}) {
  const router = useRouter()
  const [createOpen, setCreateOpen] = useState(false)
  const [formKey, setFormKey] = useState(0)
  const [state, action, pending] = useActionState(createOnboardingStatusAction, initial)
  useNotifySavedOnOk(state)
  useEffect(() => {
    if (!state.ok) return
    setCreateOpen(false)
    setFormKey((k) => k + 1)
    router.refresh()
  }, [state.ok, router])

  return (
    <section
      className={`outlines-create sf-events-add-panel${createOpen ? ' is-open' : ''}`}
      aria-label="Add status"
    >
      <div className="sf-events-add-bar">
        <button
          type="button"
          className={`gantry-toolbar-btn${createOpen ? ' gantry-toolbar-btn-muted' : ' gantry-toolbar-btn-save'}`}
          aria-expanded={createOpen}
          aria-controls="sf-onboarding-add-status-form"
          onClick={() => setCreateOpen((open) => !open)}
        >
          {createOpen ? 'Close' : 'Add +'}
        </button>
        {!createOpen ? (
          <p className="settings-hint sf-events-add-hint">
            Click Add + to create a status — drag ▣ to reorder the list.
          </p>
        ) : null}
      </div>
      {createOpen ? (
        <form
          key={formKey}
          id="sf-onboarding-add-status-form"
          action={action}
          aria-label="Create status"
          className="sf-events-form-mosaic sf-events-add-form"
        >
          <StatusFields
            formOptions={formOptions}
            templateOptions={templateOptions}
            pending={pending}
          />
          <div className="sf-events-form-actions page-settings-actions">
            <button
              type="button"
              className="gantry-toolbar-btn gantry-toolbar-btn-muted"
              disabled={pending}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="gantry-toolbar-btn gantry-toolbar-btn-save"
              disabled={pending}
            >
              {pending ? 'Saving…' : 'Create'}
            </button>
          </div>
          <Feedback state={state} />
        </form>
      ) : null}
    </section>
  )
}

function StatusUnlocksPanel({
  row,
  statuses,
  unlocks,
}: {
  row: StatusRow
  statuses: StatusRow[]
  unlocks: UnlockRow[]
}) {
  const router = useRouter()
  const [addState, addAction, addPending] = useActionState(
    addOnboardingStatusUnlockAction,
    initial,
  )
  const [removeState, removeAction, removePending] = useActionState(
    removeOnboardingStatusUnlockAction,
    initial,
  )
  const fromUnlocks = unlocks.filter((edge) => edge.fromStatusId === row.id)
  const unlockedIdList = fromUnlocks.map((edge) => edge.toStatusId).join(',')
  const unlockedIds = new Set(unlockedIdList ? unlockedIdList.split(',') : [])
  const targetChoices = statuses.filter(
    (status) => status.id !== row.id && !unlockedIds.has(status.id),
  )
  const [toStatusId, setToStatusId] = useState(targetChoices[0]?.id ?? '')
  const labelById = useMemo(() => {
    const map = new Map<string, string>()
    for (const status of statuses) {
      map.set(status.id, statusOptionLabel(status))
    }
    return map
  }, [statuses])

  useNotifySavedOnOk(addState)
  useNotifySavedOnOk(removeState)
  useEffect(() => {
    if (addState.ok || removeState.ok) router.refresh()
  }, [addState.ok, removeState.ok, router])

  useEffect(() => {
    const nextChoices = statuses.filter(
      (status) =>
        status.id !== row.id && !(unlockedIdList ? unlockedIdList.split(',') : []).includes(status.id),
    )
    const first = nextChoices[0]?.id ?? ''
    if (!toStatusId || !nextChoices.some((status) => status.id === toStatusId)) {
      setToStatusId(first)
    }
  }, [toStatusId, statuses, row.id, unlockedIdList])

  const busy = addPending || removePending
  const feedback = addState.error ? addState : removeState.error ? removeState : addState

  return (
    <div className="settings-field">
      <span>Unlocks</span>
      <p className="settings-hint">
        Entering this status as the main step also opens these steps. Open steps stay open.
        Staff still move the main step with the person status control.
      </p>
      {fromUnlocks.length === 0 ? (
        <p className="settings-hint">No unlock targets yet.</p>
      ) : (
        <ul className="sf-ads-entity-list">
          {fromUnlocks.map((edge) => (
            <li key={edge.id} className="admin-control-row">
              <span>{labelById.get(edge.toStatusId) || edge.toStatusId}</span>
              <button
                type="button"
                className="gantry-toolbar-btn gantry-toolbar-btn-muted"
                disabled={busy}
                onClick={() => {
                  const fd = new FormData()
                  fd.set('id', edge.id)
                  startTransition(() => {
                    void removeAction(fd)
                  })
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form action={addAction} className="admin-control-row">
        <input type="hidden" name="fromStatusId" value={row.id} />
        <select
          name="toStatusId"
          value={toStatusId}
          disabled={busy || targetChoices.length === 0}
          onChange={(e) => setToStatusId(e.target.value)}
        >
          {targetChoices.length === 0 ? (
            <option value="">No other statuses</option>
          ) : (
            targetChoices.map((status) => (
              <option key={status.id} value={status.id}>
                {statusOptionLabel(status)}
              </option>
            ))
          )}
        </select>
        <button
          type="submit"
          className="gantry-toolbar-btn gantry-toolbar-btn-save"
          disabled={busy || !toStatusId}
        >
          {addPending ? 'Adding…' : 'Add unlock'}
        </button>
      </form>
      <Feedback state={feedback} />
    </div>
  )
}

function EditStatusForm({
  row,
  statuses,
  formOptions,
  templateOptions,
  unlocks,
  onClose,
  onDeleted,
}: {
  row: StatusRow
  statuses: StatusRow[]
  formOptions: FormOption[]
  templateOptions: TemplateOption[]
  unlocks: UnlockRow[]
  onClose: () => void
  onDeleted: () => void
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(updateOnboardingStatusAction, initial)
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteOnboardingStatusAction,
    initial,
  )
  const [confirmDelete, setConfirmDelete] = useState(false)
  useNotifySavedOnOk(state)
  useNotifySavedOnOk(deleteState)
  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, router])
  useEffect(() => {
    if (!deleteState.ok) return
    onDeleted()
    router.refresh()
  }, [deleteState.ok, onDeleted, router])

  const busy = pending || deletePending
  const formId = `sf-onboarding-edit-status-${row.id}`
  const feedback = state.error ? state : deleteState.error ? deleteState : state
  const unlockCount = unlocks.filter((edge) => edge.fromStatusId === row.id).length

  return (
    <div className="sf-events-form-mosaic" aria-label={`Edit ${row.name}`}>
      <form
        key={`${row.id}:${row.updatedAt}:${row.reminderTemplateId}:${row.whoMayEdit}:${row.stepColor}:${row.waitsForRequiredIcons}:${row.requiredFieldKeys.join(',')}`}
        id={formId}
        action={action}
        className="sf-events-form-mosaic-form"
      >
        <input type="hidden" name="id" value={row.id} />
        <StatusFields
          row={row}
          formOptions={formOptions}
          templateOptions={templateOptions}
          pending={busy}
        />
      </form>
      <StatusUnlocksPanel row={row} statuses={statuses} unlocks={unlocks} />
      <Feedback state={feedback} />
      <div className="sf-events-form-actions admin-action-row page-settings-actions">
        <button
          type="button"
          className="gantry-toolbar-btn gantry-toolbar-btn-muted"
          disabled={busy}
          onClick={() => setConfirmDelete(true)}
        >
          Delete
        </button>
        <button
          type="button"
          className="gantry-toolbar-btn gantry-toolbar-btn-muted"
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          type="submit"
          form={formId}
          className="gantry-toolbar-btn gantry-toolbar-btn-save"
          disabled={busy}
        >
          {pending ? 'Saving…' : 'Save'}
        </button>
      </div>
      <AdminConfirmDialog
        open={confirmDelete}
        title="Delete status"
        message={
          unlockCount > 0
            ? `Delete “${row.name}”? Remove its unlock edges first, and reassign people who use it.`
            : `Delete “${row.name}”? People using it must be reassigned first.`
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false)
          const fd = new FormData()
          fd.set('id', row.id)
          startTransition(() => {
            void deleteAction(fd)
          })
        }}
      />
    </div>
  )
}

function SortableStatusRow({
  row,
  index,
  isOpen,
  busy,
  statuses,
  formOptions,
  templateOptions,
  unlocks,
  onToggle,
  onClose,
  onDeleted,
}: {
  row: StatusRow
  index: number
  isOpen: boolean
  busy: boolean
  statuses: StatusRow[]
  formOptions: FormOption[]
  templateOptions: TemplateOption[]
  unlocks: UnlockRow[]
  onToggle: () => void
  onClose: () => void
  onDeleted: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: row.id,
  })
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.85 : 1,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={`page-settings-panel${isDragging ? ' is-slot-dragging' : ''}`}
    >
      <div className="page-settings-panel-head">
        <div className="gantry-slot-title">
          <button
            type="button"
            className="gantry-slot-handle"
            aria-label={`Drag to reorder ${row.displayLabel || row.name || `status ${index + 1}`}`}
            title="Drag to reorder"
            disabled={busy}
            {...attributes}
            {...listeners}
          >
            ▣
          </button>
          <div className="gantry-slot-labels">
            <strong>{row.displayLabel || row.name}</strong>
            <span className="gantry-slot-sub">
              {row.key} · {row.phase}
              {row.bookable ? ' · bookable' : ''}
              {row.formDefinitionId ? ` · form ${row.formDefinitionId}` : ' · no form'}
              {row.formDefinitionId ? ` · edit ${whoMayEditLabel(row.whoMayEdit)}` : ''}
              {row.requiredFieldKeys.length > 0
                ? ` · ${row.requiredFieldKeys.length} required icon${row.requiredFieldKeys.length === 1 ? '' : 's'}`
                : ''}
              {row.waitsForRequiredIcons ? ' · waits for icons' : ''}
              {row.stepColor ? ` · colour ${row.stepColor}` : ''}
              {unlocks.filter((edge) => edge.fromStatusId === row.id).length > 0
                ? ` · unlocks ${unlocks.filter((edge) => edge.fromStatusId === row.id).length}`
                : ''}
              {row.phase === 'recruiting' && row.reminderTemplateId
                ? ` · reminder ${row.reminderTemplateId}`
                : ''}
            </span>
          </div>
        </div>
        <button
          type="button"
          className="gantry-toolbar-btn gantry-toolbar-btn-muted"
          aria-expanded={isOpen}
          disabled={busy}
          onClick={onToggle}
        >
          {isOpen ? 'Close' : 'Edit'}
        </button>
      </div>
      {isOpen ? (
        <div className="page-settings-panel-body">
          <EditStatusForm
            row={row}
            statuses={statuses}
            formOptions={formOptions}
            templateOptions={templateOptions}
            unlocks={unlocks}
            onClose={onClose}
            onDeleted={onDeleted}
          />
        </div>
      ) : null}
    </li>
  )
}

export function StatusesManager({
  statuses,
  formOptions,
  templateOptions,
  unlocks,
}: Props) {
  const router = useRouter()
  const dndId = useId()
  const [openId, setOpenId] = useState<string | null>(null)
  const [ordered, setOrdered] = useState(statuses)
  const [reorderPending, startReorder] = useTransition()
  const [reorderState, setReorderState] = useState<OnboardingAdminActionState>({})

  useNotifySavedOnOk(reorderState)

  useEffect(() => {
    setOrdered(statuses)
  }, [statuses])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const sortableIds = useMemo(() => ordered.map((row) => row.id), [ordered])

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const oldIndex = ordered.findIndex((row) => row.id === active.id)
    const newIndex = ordered.findIndex((row) => row.id === over.id)
    if (oldIndex < 0 || newIndex < 0) return

    const next = arrayMove(ordered, oldIndex, newIndex)
    setOrdered(next)

    const fd = new FormData()
    fd.set('orderedIds', next.map((row) => row.id).join(','))
    startReorder(async () => {
      const result = await reorderOnboardingStatusesAction({}, fd)
      setReorderState(result)
      if (result.ok) router.refresh()
      if (result.error) setOrdered(statuses)
    })
  }

  return (
    <div className="sf-onboarding-statuses-manager admin-settings-mosaic">
      <AddStatusPanel formOptions={formOptions} templateOptions={templateOptions} />

      <section className="outlines-create" aria-label="Statuses">
        <Feedback state={reorderState} />
        {ordered.length === 0 ? (
          <p className="settings-hint">No statuses yet.</p>
        ) : (
          <DndContext
            id={dndId}
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={onDragEnd}
          >
            <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
              <ul className="sf-ads-entity-list">
                {ordered.map((row, index) => {
                  const isOpen = openId === row.id
                  return (
                    <SortableStatusRow
                      key={row.id}
                      row={row}
                      index={index}
                      isOpen={isOpen}
                      busy={reorderPending}
                      statuses={ordered}
                      formOptions={formOptions}
                      templateOptions={templateOptions}
                      unlocks={unlocks}
                      onToggle={() => setOpenId(isOpen ? null : row.id)}
                      onClose={() => setOpenId(null)}
                      onDeleted={() => setOpenId(null)}
                    />
                  )
                })}
              </ul>
            </SortableContext>
          </DndContext>
        )}
      </section>
    </div>
  )
}

export type { StatusRow }
