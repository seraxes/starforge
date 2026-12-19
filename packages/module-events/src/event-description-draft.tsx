'use client'

import React, { useState } from 'react'

import {
  decideEventDescriptionDraftInsert,
  EVENT_AI_DRAFT_NOTES_MAX,
  EVENT_AI_DRAFT_REPLACE_CONFIRM,
  type EventDescriptionDraftInput,
  type EventDescriptionDraftResult,
} from './ai-draft-rules'

function fieldValue(form: HTMLFormElement | null, name: string): string {
  const el = form?.elements.namedItem(name)
  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLTextAreaElement
  ) {
    return el.value
  }
  return ''
}

function draftInputFromForm(
  form: HTMLFormElement | null,
  notes: string,
  eventId?: string,
): EventDescriptionDraftInput {
  return {
    eventId,
    title: fieldValue(form, 'title'),
    categoryId: fieldValue(form, 'categoryId'),
    venueId: fieldValue(form, 'venueId'),
    startsAt: fieldValue(form, 'startsAt'),
    endsAt: fieldValue(form, 'endsAt'),
    capacity: fieldValue(form, 'capacity'),
    notes,
  }
}

export function EventDescriptionDraftControls({
  enabled,
  chrome,
  eventId,
  currentDescription,
  disabled,
  action,
  onInsert,
}: {
  enabled: boolean
  chrome: 'admin' | 'public'
  eventId?: string
  currentDescription: string
  disabled?: boolean
  action: (input: EventDescriptionDraftInput) => Promise<EventDescriptionDraftResult>
  onInsert: (html: string) => void
}) {
  const [notes, setNotes] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  if (!enabled) return null

  const btnClass =
    chrome === 'public'
      ? 'sf-public-btn sf-public-btn-ghost'
      : 'gantry-toolbar-btn gantry-toolbar-btn-muted'

  async function onDraft(event: React.MouseEvent<HTMLButtonElement>) {
    const form = event.currentTarget.form
    const decision = decideEventDescriptionDraftInsert({
      currentHtml: currentDescription,
      confirmed: false,
    })
    if (decision === 'confirm') {
      if (!window.confirm(EVENT_AI_DRAFT_REPLACE_CONFIRM)) return
    }
    setPending(true)
    setError('')
    try {
      const result = await action(draftInputFromForm(form, notes, eventId))
      if (!result.ok || !result.text) {
        setError(result.error || 'Could not draft a description. Try again.')
        return
      }
      onInsert(result.text)
    } catch {
      setError('Could not draft a description. Try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="sf-events-ai-draft">
      <label className="settings-field settings-field-wide">
        <span>Notes for the draft (optional)</span>
        <textarea
          rows={2}
          maxLength={EVENT_AI_DRAFT_NOTES_MAX}
          value={notes}
          disabled={disabled || pending}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Short bullets the draft should use…"
        />
      </label>
      <div className="sf-events-ai-draft-actions">
        <button
          type="button"
          className={btnClass}
          disabled={disabled || pending}
          onClick={onDraft}
        >
          {pending ? 'Drafting…' : 'Draft description'}
        </button>
      </div>
      {error ? (
        <p
          className={chrome === 'public' ? 'sf-events-manage-error' : 'admin-inline-error'}
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </div>
  )
}
