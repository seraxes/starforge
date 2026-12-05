'use client'

import React, { useActionState, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

import {
  computeLiveValues,
  htmlInputTypeForField,
  isDateTimeFieldType,
  type FormFieldDef,
} from '@/modules/forms/api'

import {
  saveOnboardingStatusFormAction,
  type OnboardingAdminActionState,
} from '../actions'

const initial: OnboardingAdminActionState = {}

export type StatusFormEditorProps = {
  definitionId: string
  fields: FormFieldDef[]
  /** Prior submission values keyed by field name (strings). */
  initialValues?: Record<string, string>
  /**
   * Person whose form is edited. Omit on the driver home (subject = signed-in user).
   * Required on the person card when staff edit someone else.
   */
  subjectUserId?: string
  submitLabel?: string
  /** Extra class on the outer wrapper (admin vs public). */
  className?: string
  /** Public driver home uses sf-public-btn*; admin keeps sf-form-submit. */
  submitClassName?: string
}

function seedValues(
  fields: FormFieldDef[],
  initialValues: Record<string, string> | undefined,
): Record<string, string> {
  const init: Record<string, string> = {}
  for (const field of fields) {
    const fromPrior = initialValues?.[field.name]
    if (fromPrior != null && String(fromPrior).trim() !== '') {
      init[field.name] = String(fromPrior)
    } else {
      init[field.name] = field.defaultValue ?? ''
    }
  }
  return init
}

/** Shared status-form editor for driver home and the person card. */
export function OnboardingStatusFormEditor({
  definitionId,
  fields,
  initialValues,
  subjectUserId,
  submitLabel = 'Save',
  className,
  submitClassName = 'sf-form-submit',
}: StatusFormEditorProps) {
  const router = useRouter()
  const [state, action, pending] = useActionState(saveOnboardingStatusFormAction, initial)
  const [values, setValues] = useState<Record<string, string>>(() =>
    seedValues(fields, initialValues),
  )
  const [fileNames, setFileNames] = useState<Record<string, string>>({})

  useEffect(() => {
    setValues(seedValues(fields, initialValues))
    setFileNames({})
  }, [fields, initialValues, definitionId])

  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state.ok, router])

  const live = useMemo(() => computeLiveValues(fields, values), [fields, values])
  const hasFileFields = useMemo(() => fields.some((f) => f.type === 'file'), [fields])

  function setFieldValue(name: string, value: string) {
    setValues((prev) => ({ ...prev, [name]: value }))
  }

  function renderField(field: FormFieldDef) {
    if (!live.visible[field.name]) return null
    if (field.type === 'captcha') return null

    const key = field.id || field.name
    const required = live.required[field.name]
    const value = live.values[field.name] ?? ''

    if (field.type === 'hidden') {
      return (
        <input
          key={key}
          type="hidden"
          name={field.name}
          value={value || field.defaultValue || ''}
          readOnly
        />
      )
    }

    if (field.type === 'file') {
      const accept =
        field.upload?.accept ||
        'image/png,image/jpeg,image/gif,image/webp,application/pdf'
      const chosen = fileNames[field.name]
      const existing = (initialValues?.[field.name] ?? '').trim()
      const fileRequired = required && !existing
      return (
        <label key={key} className="sf-form-field sf-form-field-file">
          <span>
            {field.label}
            {fileRequired ? <abbr title="required">*</abbr> : null}
          </span>
          <input
            type="file"
            name={field.name}
            accept={accept}
            required={fileRequired}
            disabled={pending}
            onChange={(e) => {
              const file = e.target.files?.[0]
              setFileNames((prev) => ({
                ...prev,
                [field.name]: file?.name ?? '',
              }))
              setFieldValue(field.name, file ? 'pending' : existing)
            }}
          />
          {chosen ? (
            <span className="sf-form-field-hint sf-form-file-name">{chosen}</span>
          ) : existing ? (
            <span className="sf-form-field-hint sf-form-file-name">
              Current file: {existing}
            </span>
          ) : null}
          {field.description ? (
            <span className="sf-form-field-hint">{field.description}</span>
          ) : null}
        </label>
      )
    }

    if (field.type === 'checkbox') {
      return (
        <label key={key} className="sf-form-field sf-form-field-check">
          <span className="sf-form-check-row">
            <input
              type="checkbox"
              name={field.name}
              value="on"
              checked={value === 'on' || value === 'true' || value === '1'}
              required={required}
              disabled={pending}
              onChange={(e) => setFieldValue(field.name, e.target.checked ? 'on' : '')}
            />
            <span>
              {field.label}
              {required ? <abbr title="required">*</abbr> : null}
            </span>
          </span>
          {field.description ? (
            <span className="sf-form-field-hint">{field.description}</span>
          ) : null}
        </label>
      )
    }

    if (field.type === 'select') {
      return (
        <label key={key} className="sf-form-field">
          <span>
            {field.label}
            {required ? <abbr title="required">*</abbr> : null}
          </span>
          <select
            name={field.name}
            required={required}
            disabled={pending}
            value={value}
            onChange={(e) => setFieldValue(field.name, e.target.value)}
          >
            <option value="" disabled>
              {field.placeholder || 'Select…'}
            </option>
            {(field.options ?? []).map((opt) => (
              <option key={opt.value} value={opt.value} disabled={Boolean(opt.disabled)}>
                {opt.label}
              </option>
            ))}
          </select>
          {field.description ? (
            <span className="sf-form-field-hint">{field.description}</span>
          ) : null}
        </label>
      )
    }

    if (field.type === 'radio' || field.type === 'checkbox-group') {
      const multi = field.type === 'checkbox-group'
      const picked = new Set(value.split(',').map((s) => s.trim()).filter(Boolean))
      return (
        <fieldset key={key} className="sf-form-field sf-form-field-options">
          <legend>
            {field.label}
            {required ? <abbr title="required">*</abbr> : null}
          </legend>
          <ul className="sf-form-options">
            {(field.options ?? []).map((opt) => (
              <li key={opt.value}>
                <label className="sf-form-option">
                  <input
                    type={multi ? 'checkbox' : 'radio'}
                    name={field.name}
                    value={opt.value}
                    checked={multi ? picked.has(opt.value) : value === opt.value}
                    required={required && !multi ? !value : undefined}
                    disabled={pending || Boolean(opt.disabled)}
                    onChange={(e) => {
                      if (!multi) {
                        setFieldValue(field.name, e.target.value)
                        return
                      }
                      const next = new Set(picked)
                      if (e.target.checked) next.add(opt.value)
                      else next.delete(opt.value)
                      setFieldValue(field.name, [...next].join(','))
                    }}
                  />
                  <span>{opt.label}</span>
                </label>
              </li>
            ))}
          </ul>
          {field.description ? (
            <span className="sf-form-field-hint">{field.description}</span>
          ) : null}
        </fieldset>
      )
    }

    if (field.type === 'textarea') {
      return (
        <label key={key} className="sf-form-field">
          <span>
            {field.label}
            {required ? <abbr title="required">*</abbr> : null}
          </span>
          <textarea
            name={field.name}
            rows={5}
            required={required}
            placeholder={field.placeholder || undefined}
            minLength={field.stringConstraints?.minLength}
            maxLength={field.stringConstraints?.maxLength}
            disabled={pending}
            value={value}
            onChange={(e) => setFieldValue(field.name, e.target.value)}
          />
          {field.description ? (
            <span className="sf-form-field-hint">{field.description}</span>
          ) : null}
        </label>
      )
    }

    if (field.type === 'computed') {
      return (
        <label key={key} className="sf-form-field sf-form-field-computed">
          <span>{field.label}</span>
          <input type="text" name={field.name} value={value} readOnly disabled={pending} />
          {field.description ? (
            <span className="sf-form-field-hint">{field.description}</span>
          ) : null}
        </label>
      )
    }

    if (isDateTimeFieldType(field.type)) {
      const inputType = htmlInputTypeForField(field.type)!
      return (
        <label key={key} className="sf-form-field">
          <span>
            {field.label}
            {required ? <abbr title="required">*</abbr> : null}
          </span>
          <input
            type={inputType}
            name={field.name}
            required={required}
            min={field.constraints?.min || undefined}
            max={field.constraints?.max || undefined}
            disabled={pending}
            value={value}
            onChange={(e) => setFieldValue(field.name, e.target.value)}
          />
          {field.description ? (
            <span className="sf-form-field-hint">{field.description}</span>
          ) : null}
        </label>
      )
    }

    const inputType =
      field.type === 'email'
        ? 'email'
        : field.type === 'number'
          ? 'number'
          : field.type === 'tel'
            ? 'tel'
            : field.type === 'url'
              ? 'url'
              : 'text'

    return (
      <label key={key} className="sf-form-field">
        <span>
          {field.label}
          {required ? <abbr title="required">*</abbr> : null}
        </span>
        <input
          type={inputType}
          name={field.name}
          required={required}
          placeholder={field.placeholder || undefined}
          min={field.numberBounds?.min}
          max={field.numberBounds?.max}
          minLength={field.stringConstraints?.minLength}
          maxLength={field.stringConstraints?.maxLength}
          pattern={field.stringConstraints?.pattern || undefined}
          title={field.stringConstraints?.patternMessage || undefined}
          autoComplete="off"
          disabled={pending}
          value={value}
          onChange={(e) => setFieldValue(field.name, e.target.value)}
        />
        {field.description ? (
          <span className="sf-form-field-hint">{field.description}</span>
        ) : null}
      </label>
    )
  }

  return (
    <div
      className={className ? `sf-form ${className}` : 'sf-form'}
      data-sf-form="onboarding-status"
      data-sf-definition={definitionId}
    >
      <form
        action={action}
        className="sf-form-fields"
        noValidate
        encType={hasFileFields ? 'multipart/form-data' : undefined}
      >
        <input type="hidden" name="definitionId" value={definitionId} />
        {subjectUserId ? (
          <input type="hidden" name="subjectUserId" value={subjectUserId} />
        ) : null}

        {fields.map((field) => renderField(field))}

        {state.error ? (
          <p className="sf-form-error" role="alert">
            {state.error}
          </p>
        ) : null}
        {state.ok && state.message ? (
          <p className="sf-form-ok" role="status">
            {state.message}
          </p>
        ) : null}

        <button type="submit" className={submitClassName} disabled={pending}>
          {pending ? 'Saving…' : submitLabel}
        </button>
      </form>
    </div>
  )
}
