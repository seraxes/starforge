'use client'

import React from 'react'
import { z } from 'zod'

import type { WizardPreviewProps, WizardStepComponentProps, WizardStepDefinition } from './types'

/** Shared values for the slice-4 dummy wizard (not the real page slides). */
export type DummyWizardValues = {
  pick: string
  label: string
  note: string
}

export const DUMMY_WIZARD_INITIAL: DummyWizardValues = {
  pick: '',
  label: '',
  note: '',
}

const pickSchema = z.object({
  pick: z.string().trim().min(1),
})

const labelSchema = z.object({
  label: z.string().trim().min(1),
})

const noteSchema = z.object({
  note: z.string().max(160),
})

const reviewSchema = z.object({}).passthrough()

function DummyPickStep({ values, setValues }: WizardStepComponentProps<DummyWizardValues>) {
  return (
    <div className="sf-social-wizard-step-body">
      <p className="sf-social-wizard-lede">Pick one (auto-advances).</p>
      <div className="sf-social-wizard-choice-row">
        {['alpha', 'beta', 'gamma'].map((choice) => (
          <button
            key={choice}
            type="button"
            className={
              values.pick === choice
                ? 'sf-social-btn sf-social-btn-primary'
                : 'sf-social-btn'
            }
            onClick={() => setValues({ pick: choice })}
          >
            {choice}
          </button>
        ))}
      </div>
    </div>
  )
}

function DummyLabelStep({ values, setValues }: WizardStepComponentProps<DummyWizardValues>) {
  return (
    <div className="sf-social-wizard-step-body">
      <label className="settings-field">
        <span>Label</span>
        <input
          type="text"
          value={values.label}
          maxLength={80}
          onChange={(event) => setValues({ label: event.target.value })}
        />
      </label>
    </div>
  )
}

function DummyNoteStep({ values, setValues }: WizardStepComponentProps<DummyWizardValues>) {
  return (
    <div className="sf-social-wizard-step-body">
      <label className="settings-field">
        <span>Note (optional)</span>
        <textarea
          value={values.note}
          rows={3}
          maxLength={160}
          onChange={(event) => setValues({ note: event.target.value })}
        />
      </label>
    </div>
  )
}

function DummyReviewStep({ values }: WizardStepComponentProps<DummyWizardValues>) {
  return (
    <div className="sf-social-wizard-step-body">
      <p className="sf-social-wizard-lede">Review the dummy values.</p>
      <dl className="sf-social-wizard-review">
        <div>
          <dt>Pick</dt>
          <dd>{values.pick || '—'}</dd>
        </div>
        <div>
          <dt>Label</dt>
          <dd>{values.label || '—'}</dd>
        </div>
        <div>
          <dt>Note</dt>
          <dd>{values.note || '—'}</dd>
        </div>
      </dl>
    </div>
  )
}

export function DummyWizardPreview({ values }: WizardPreviewProps<DummyWizardValues>) {
  return (
    <aside className="sf-social-wizard-preview" aria-label="Preview">
      <p className="sf-social-wizard-preview-title">Live preview</p>
      <p className="sf-social-wizard-preview-line">
        <strong>{values.label || 'Untitled'}</strong>
      </p>
      <p className="sf-social-wizard-preview-line sf-social-wizard-preview-muted">
        {values.pick || 'No pick'} · {values.note || 'No note'}
      </p>
    </aside>
  )
}

/** Dummy step registry for slice 4 — not the real page create slides. */
export function createDummyWizardSteps(
  onLeaveLog?: (stepId: string) => void,
): WizardStepDefinition<DummyWizardValues>[] {
  return [
    {
      id: 'pick',
      title: 'Pick',
      schema: pickSchema,
      component: DummyPickStep,
      autoAdvance: true,
      onLeave: ({ stepId }) => {
        onLeaveLog?.(stepId)
      },
    },
    {
      id: 'label',
      title: 'Label',
      schema: labelSchema,
      component: DummyLabelStep,
      onLeave: ({ stepId }) => {
        onLeaveLog?.(stepId)
      },
    },
    {
      id: 'note',
      title: 'Note',
      schema: noteSchema,
      component: DummyNoteStep,
      optional: true,
      onLeave: ({ stepId }) => {
        onLeaveLog?.(stepId)
      },
    },
    {
      id: 'review',
      title: 'Review',
      schema: reviewSchema,
      component: DummyReviewStep,
    },
  ]
}
