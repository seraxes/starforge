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
  openSupportTicketAction,
  type SupportOpenTicketActionState,
} from '../actions'
import type { SupportOpenableKind } from '../types'

const initial: SupportOpenTicketActionState = {}

type Props = {
  kinds: SupportOpenableKind[]
}

function initialFieldValues(fields: FormFieldDef[]): Record<string, string> {
  const init: Record<string, string> = {}
  for (const field of fields) {
    init[field.name] = field.defaultValue ?? ''
  }
  return init
}

/** Member open form for an enabled kind the viewer may open. No reply box. */
export function OpenRequestForm({ kinds }: Props) {
  const router = useRouter()
  const [state, action, pending] = useActionState(openSupportTicketAction, initial)
  const [kindKey, setKindKey] = useState(kinds[0]?.key ?? '')
  const selected = useMemo(
    () => kinds.find((row) => row.key === kindKey) ?? kinds[0] ?? null,
    [kinds, kindKey],
  )
  const fields = selected?.fields ?? []
  const [values, setValues] = useState<Record<string, string>>(() =>
    initialFieldValues(fields),
  )
  const [fileNames, setFileNames] = useState<Record<string, string>>({})

  useEffect(() => {
    setValues(initialFieldValues(selected?.fields ?? []))
    setFileNames({})
  }, [selected?.key])

  useEffect(() => {
    if (state.ok) {
      setValues(initialFieldValues(selected?.fields ?? []))
      setFileNames({})
      router.refresh()
    }
  }, [state.ok, router, selected?.key])

  const live = useMemo(() => computeLiveValues(fields, values), [fields, values])
  const hasFileFields = useMemo(() => fields.some((f) => f.type === 'file'), [fields])

  if (kinds.length === 0) {
    return <p className="lede">No request kinds are available to open right now.</p>
  }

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
      return (
        <label key={key} className="sf-form-field sf-form-field-file">
          <span>
            {field.label}
            {required ? <abbr title="required">*</abbr> : null}
          </span>
          <input
            type="file"
            name={field.name}
            accept={accept}
            required={required}
            disabled={pending}
            onChange={(e) => {
              const file = e.target.files?.[0]
              setFileNames((prev) => ({
                ...prev,
                [field.name]: file?.name ?? '',
              }))
              setFieldValue(field.name, file ? 'pending' : '')
            }}
          />
          {chosen ? (
            <span className="sf-form-field-hint sf-form-file-name">{chosen}</span>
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
              value="true"
              checked={value === 'true' || value === '1' || value === 'on'}
              required={required}
              disabled={pending}
              onChange={(e) => setFieldValue(field.name, e.target.checked ? 'true' : '')}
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
            <option value="">Select…</option>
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
    <div className="sf-form" data-sf-form="support-open">
      <form
        action={action}
        className="sf-form-fields"
        noValidate
        encType={hasFileFields ? 'multipart/form-data' : undefined}
      >
        <label className="sf-form-field">
          <span>Kind</span>
          <select
            name="kindKey"
            value={selected?.key ?? ''}
            disabled={pending}
            onChange={(e) => setKindKey(e.target.value)}
            required
          >
            {kinds.map((row) => (
              <option key={row.key} value={row.key}>
                {row.label}
              </option>
            ))}
          </select>
        </label>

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

        <button
          type="submit"
          className="sf-public-btn sf-public-btn-primary"
          disabled={pending || !selected}
        >
          {pending ? 'Sending…' : 'Open request'}
        </button>
      </form>
    </div>
  )
}
