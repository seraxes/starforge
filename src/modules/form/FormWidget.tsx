'use client'

import React, { useActionState, useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'

import { submitFormAction, type FormSubmitActionState } from '@/modules/forms/actions'
import {
  describeDateTimeConstraints,
  htmlInputTypeForField,
  isDateTimeFieldType,
} from '@/modules/forms/date-constraints'
import { computeLiveValues } from '@/modules/forms/evaluate'
import type { FormFieldDef, FormFieldOption, FormSectionDef, ResolvedCaptcha } from '@/modules/forms/types'
import { formFieldChoices, normalizeFormSections } from '@/modules/forms/definition'
import { LAYOUT_WIDTH_FULL } from '@/modules/forms/rows'

import { TurnstileWidget } from './TurnstileWidget'

export type FormWidgetProps = {
  formKey: string
  slotId: string
  layoutId?: string
  definitionId?: string | null
  heading?: string
  fields: FormFieldDef[]
  sections?: FormSectionDef[]
  successMessage: string
  submitLabel: string
  useSiteCaptchaDefault: boolean
  /** Pre-resolved on the server — never import `@/modules/forms/captcha` here. */
  captcha: ResolvedCaptcha
}

const initialState: FormSubmitActionState = {}

function OptionMedia({
  option,
  fileFallback,
}: {
  option: FormFieldOption
  fileFallback: string
}) {
  const media = option.media
  if (!media?.url && !media?.mediaId) return null
  // Prefer library id redirect; fall back to stored/resolved URL.
  const src = media.mediaId ? `/api/media/${media.mediaId}` : media.url || ''
  if (!src) return null
  if (media.kind === 'file') {
    return (
      <a className="sf-form-option-file" href={src} target="_blank" rel="noreferrer">
        {media.alt || fileFallback}
      </a>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- library / URL bind via SF-28 pipeline
    <img
      className="sf-form-option-media"
      src={src}
      alt={media.alt || option.label}
      width={32}
      height={32}
    />
  )
}

function initialFieldValues(fields: FormFieldDef[]): Record<string, string> {
  const init: Record<string, string> = {}
  for (const f of fields) {
    init[f.name] = f.defaultValue ?? ''
  }
  return init
}

export function FormWidget(props: FormWidgetProps) {
  const t = useTranslations('product:forms')
  const [state, formAction, pending] = useActionState(submitFormAction, initialState)
  const formRef = React.useRef<HTMLFormElement>(null)
  const [values, setValues] = useState<Record<string, string>>(() =>
    initialFieldValues(props.fields),
  )
  const [fileNames, setFileNames] = useState<Record<string, string>>({})

  const live = useMemo(
    () => computeLiveValues(props.fields, values),
    [props.fields, values],
  )

  const sections = useMemo(
    () => normalizeFormSections(props.sections, props.fields),
    [props.sections, props.fields],
  )

  const hasFileFields = useMemo(
    () => props.fields.some((f) => f.type === 'file'),
    [props.fields],
  )

  const captchaFieldNames = useMemo(
    () => props.fields.filter((f) => f.type === 'captcha').map((f) => f.name),
    [props.fields],
  )
  const hasCaptchaField = captchaFieldNames.length > 0
  const firstCaptchaName = captchaFieldNames[0] ?? null

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset()
      setValues(initialFieldValues(props.fields))
      setFileNames({})
      const redirectTo = state.redirectUrl
      if (redirectTo && redirectTo.startsWith('/') && !redirectTo.startsWith('//')) {
        window.location.assign(redirectTo)
      }
    }
  }, [state.ok, state.message, state.redirectUrl, props.fields])

  function setFieldValue(name: string, value: string) {
    setValues((prev) => ({ ...prev, [name]: value }))
  }

  if (state.ok) {
    const redirecting =
      Boolean(state.redirectUrl) &&
      state.redirectUrl!.startsWith('/') &&
      !state.redirectUrl!.startsWith('//')
    return (
      <div className="sf-form sf-form-success" data-sf-form={props.formKey} role="status">
        {props.heading ? <h3 className="sf-form-heading">{props.heading}</h3> : null}
        <p className="sf-form-success-message">{state.message || props.successMessage}</p>
        {redirecting ? (
          <p className="sf-form-success-redirect">{t('redirecting')}</p>
        ) : null}
      </div>
    )
  }

  const showTurnstile =
    props.captcha.required &&
    props.captcha.provider === 'turnstile' &&
    Boolean(props.captcha.siteKey)

  function renderField(field: FormFieldDef) {
    if (!live.visible[field.name]) return null
    const key = field.id || field.name
    const required = live.required[field.name]
    const value = live.values[field.name] ?? ''

    if (field.type === 'captcha') {
      // Only the first captcha field hosts the widget (one Turnstile per form).
      if (field.name !== firstCaptchaName) {
        return (
          <div key={key} className="sf-form-field sf-form-field-captcha" aria-hidden="true" />
        )
      }
      if (showTurnstile && props.captcha.siteKey) {
        return (
          <div key={key} className="sf-form-field sf-form-field-captcha">
            {field.label ? <span className="sf-form-captcha-label">{field.label}</span> : null}
            <TurnstileWidget siteKey={props.captcha.siteKey} />
            {field.description ? (
              <span className="sf-form-field-hint">{field.description}</span>
            ) : null}
          </div>
        )
      }
      if (props.captcha.required && props.captcha.provider === 'turnstile' && !props.captcha.siteKey) {
        return (
          <p key={key} className="sf-form-error" role="alert">
            {t('captchaNotConfigured')}
          </p>
        )
      }
      // Site captcha off / other provider stub — idle (do not block public submit).
      return null
    }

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
            {required ? <abbr title={t('requiredAbbr')}>*</abbr> : null}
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
              // Keep live state non-empty so requireWhen / showWhen can react.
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
              value="on"
              checked={value === 'on' || value === 'true' || value === '1'}
              required={required}
              disabled={pending}
              onChange={(e) => setFieldValue(field.name, e.target.checked ? 'on' : '')}
            />
            <span>
              {field.label}
              {required ? <abbr title={t('requiredAbbr')}>*</abbr> : null}
            </span>
          </span>
          {field.description ? (
            <span className="sf-form-field-hint">{field.description}</span>
          ) : null}
        </label>
      )
    }

    if (field.type === 'select') {
      const choices = formFieldChoices(field)
      const hasBlank = choices.some((opt) => opt.value === '')
      return (
        <label key={key} className="sf-form-field">
          <span>
            {field.label}
            {required ? <abbr title={t('requiredAbbr')}>*</abbr> : null}
          </span>
          <select
            name={field.name}
            required={required}
            disabled={pending}
            value={value}
            onChange={(e) => setFieldValue(field.name, e.target.value)}
          >
            {hasBlank ? null : (
              <option value="" disabled>
                {field.placeholder || t('selectPlaceholder')}
              </option>
            )}
            {choices.map((opt) => (
              <option key={opt.value || '_blank'} value={opt.value} disabled={Boolean(opt.disabled)}>
                {opt.label}
              </option>
            ))}
          </select>
          <ul className="sf-form-option-media-list" aria-hidden={!field.options?.some((o) => o.media)}>
            {(field.options ?? [])
              .filter((o) => o.media)
              .map((opt) => (
                <li key={opt.value}>
                  <OptionMedia option={opt} fileFallback={t('fileFallback')} />
                  <span>{opt.label}</span>
                </li>
              ))}
          </ul>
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
            {required ? <abbr title={t('requiredAbbr')}>*</abbr> : null}
          </legend>
          <ul className="sf-form-options">
            {(field.type === 'radio' ? formFieldChoices(field) : (field.options ?? [])).map((opt) => (
              <li key={opt.value || '_blank'}>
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
                  <OptionMedia option={opt} fileFallback={t('fileFallback')} />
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
            {required ? <abbr title={t('requiredAbbr')}>*</abbr> : null}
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
          {field.description || field.computed?.expression ? (
            <span className="sf-form-field-hint">
              {field.description || `= ${field.computed?.expression}`}
            </span>
          ) : null}
        </label>
      )
    }

    if (isDateTimeFieldType(field.type)) {
      const inputType = htmlInputTypeForField(field.type)!
      const constraintHint = describeDateTimeConstraints(field.type, field.constraints)
      const hint = [field.description, constraintHint].filter(Boolean).join(' · ')
      return (
        <label key={key} className="sf-form-field">
          <span>
            {field.label}
            {required ? <abbr title={t('requiredAbbr')}>*</abbr> : null}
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
          {hint ? <span className="sf-form-field-hint">{hint}</span> : null}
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
          {required ? <abbr title={t('requiredAbbr')}>*</abbr> : null}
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
          autoComplete={
            field.name === 'email' ? 'email' : field.name === 'name' ? 'name' : 'off'
          }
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
      className="sf-form"
      data-sf-form={props.formKey}
      data-sf-slot={props.slotId}
      data-sf-definition={props.definitionId ?? undefined}
    >
      {props.heading ? <h3 className="sf-form-heading">{props.heading}</h3> : null}
      <form
        ref={formRef}
        action={formAction}
        className="sf-form-fields"
        noValidate
        encType={hasFileFields ? 'multipart/form-data' : undefined}
      >
        <input type="hidden" name="formKey" value={props.formKey} />
        <input type="hidden" name="slotId" value={props.slotId} />
        <input type="hidden" name="layoutId" value={props.layoutId ?? ''} />
        <input type="hidden" name="definitionId" value={props.definitionId ?? ''} />
        <input type="hidden" name="fieldsJson" value={JSON.stringify(props.fields)} />
        <input type="hidden" name="successMessage" value={props.successMessage} />
        <input
          type="hidden"
          name="useSiteCaptchaDefault"
          value={props.useSiteCaptchaDefault ? '1' : '0'}
        />

        <div className="sf-form-hp" aria-hidden="true">
          <label>
            {t('honeypotWebsite')}
            <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
          </label>
        </div>

        {sections.map((section) => {
          const visibleInSection = section.rows.some((row) =>
            row.columns.some((col) => {
              const field = props.fields.find((f) => f.name === col.fieldName)
              return field ? live.visible[field.name] : false
            }),
          )
          if (!visibleInSection) return null
          return (
            <div key={section.id} className="sf-form-section">
              {sections.length > 1 || section.label !== 'Fields' ? (
                <h4 className="sf-form-section-title">{section.label}</h4>
              ) : null}
              {section.rows.map((row) => {
                const placed = row.columns
                  .map((col) => {
                    const field = props.fields.find((f) => f.name === col.fieldName)
                    if (!field || !live.visible[field.name]) return null
                    return { col, field }
                  })
                  .filter((entry): entry is { col: (typeof row.columns)[number]; field: FormFieldDef } =>
                    Boolean(entry),
                  )
                if (!placed.length) return null
                const hiddenFields = placed.filter((p) => p.field.type === 'hidden')
                const cols = placed.filter((p) => p.field.type !== 'hidden')
                const multi = cols.length > 1
                return (
                  <div
                    key={row.id}
                    className={`sf-form-row${multi ? ' sf-form-row-multi' : ''}`}
                    data-sf-form-row={row.id}
                  >
                    {hiddenFields.map(({ field }) => renderField(field))}
                    {cols.map(({ col, field }) => {
                      const pct = col.width || LAYOUT_WIDTH_FULL
                      const rendered = renderField(field)
                      if (rendered == null) return null
                      return (
                        <div
                          key={field.id || field.name}
                          className="sf-form-col"
                          data-sf-width={pct}
                          style={{
                            flex: multi ? `${pct} 1 0` : '1 1 auto',
                            maxWidth: multi ? `${pct}%` : undefined,
                            width: multi ? `${pct}%` : undefined,
                            minWidth: 0,
                          }}
                        >
                          {rendered}
                        </div>
                      )
                    })}
                  </div>
                )
              })}
            </div>
          )
        })}

        {/* Fallback placement when form uses site default but has no captcha field. */}
        {!hasCaptchaField && showTurnstile && props.captcha.siteKey ? (
          <TurnstileWidget siteKey={props.captcha.siteKey} />
        ) : null}

        {!hasCaptchaField &&
        props.captcha.required &&
        props.captcha.provider === 'turnstile' &&
        !props.captcha.siteKey ? (
          <p className="sf-form-error" role="alert">
            {t('captchaNotConfigured')}
          </p>
        ) : null}

        {state.error ? (
          <p className="sf-form-error" role="alert">
            {state.error}
          </p>
        ) : null}

        <button type="submit" className="sf-form-submit" disabled={pending}>
          {pending ? t('sending') : props.submitLabel}
        </button>
      </form>
    </div>
  )
}
