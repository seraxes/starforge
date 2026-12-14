import {
  isDateTimeFieldType,
  normalizeDateTimeConstraints,
} from './date-constraints'
import { normalizeFieldLogic } from './logic'
import { fieldsToJsonSchema, normalizeFormJsonSchema, syncSchemaFromFields } from './schema-json'
import { normalizeSuccessRedirectUrl } from './csv'
import { clampGridWidth, LAYOUT_WIDTH_FULL } from '@/core/modules/grid'

import {
  DEFAULT_CONTACT_FORM_ID,
  defaultMessagesForPreset,
  fieldsForPreset,
  isFormPresetId,
} from './presets'
import {
  appendOrphanFieldRows,
  createRowDraft,
  ensureFormSectionsEmptyRows,
  normalizeSectionRows,
  sectionFieldNames,
} from './rows'
import type {
  FormComputedConfig,
  FormDefinitionDocument,
  FormEmailNotifyConfig,
  FormFieldDef,
  FormFieldOption,
  FormFieldType,
  FormFileUploadConfig,
  FormNumberBounds,
  FormOptionMedia,
  FormPresetId,
  FormSectionDef,
  FormStringConstraints,
  FormValidateExpr,
} from './types'
import { isFormFieldType } from './schema-json'
import { resolveFormFieldUniqueKey } from './unique-fields'
import { accessTagsForStorage } from '@/core/acl/nav-access'

const RESERVED_NAMES = new Set(['website', 'cf-turnstile-response'])

const OPTION_TYPES = new Set<FormFieldType>(['select', 'radio', 'checkbox-group'])

function newFieldId(): string {
  return `fld_${Math.random().toString(36).slice(2, 10)}`
}

function newSectionId(): string {
  return `sec_${Math.random().toString(36).slice(2, 10)}`
}

function slugifyName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_:-]/g, '')
}

function normalizeOptionMedia(raw: unknown): FormOptionMedia | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const row = raw as Record<string, unknown>
  const media: FormOptionMedia = {}
  if (typeof row.mediaId === 'string' && row.mediaId.trim()) media.mediaId = row.mediaId.trim()
  if (typeof row.url === 'string' && row.url.trim()) media.url = row.url.trim()
  if (typeof row.alt === 'string' && row.alt.trim()) media.alt = row.alt.trim()
  if (row.kind === 'image' || row.kind === 'icon' || row.kind === 'file') media.kind = row.kind
  if (!media.mediaId && !media.url) return undefined
  if (!media.kind) {
    media.kind = media.url && /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(media.url) ? 'image' : 'file'
  }
  return media
}

function parsePriceAmount(raw: unknown): number | undefined {
  if (raw == null || raw === '') return undefined
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim())
  if (!Number.isFinite(n)) return undefined
  return Math.trunc(n)
}

function normalizeOptions(raw: unknown): FormFieldOption[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const options: FormFieldOption[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const row = entry as Record<string, unknown>
    const rawValue = typeof row.value === 'string' ? row.value.trim() : null
    const rawLabel = typeof row.label === 'string' ? row.label.trim() : ''
    // Keep an explicit blank value when a label is present (e.g. Prefer not to say).
    if (rawValue === '' && rawLabel) {
      const option: FormFieldOption = { value: '', label: rawLabel }
      const media = normalizeOptionMedia(row.media)
      if (media) option.media = media
      const priceAmount = parsePriceAmount(row.priceAmount)
      if (priceAmount != null) option.priceAmount = priceAmount
      options.push(option)
      continue
    }
    const value = rawValue !== null ? rawValue : rawLabel
    // Drop a choice that has neither a value nor a label. A labeled blank
    // was already kept above so select/radio can move it onto emptyOptionLabel.
    if (!value) continue
    const label = rawLabel || value
    const option: FormFieldOption = { value, label }
    const media = normalizeOptionMedia(row.media)
    if (media) option.media = media
    const priceAmount = parsePriceAmount(row.priceAmount)
    if (priceAmount != null) option.priceAmount = priceAmount
    options.push(option)
  }
  return options.length ? options : undefined
}

/**
 * Choices a select or radio should render.
 * A non-empty `emptyOptionLabel` is the blank choice (`value: ''`), first.
 */
export function formFieldChoices(
  field: Pick<FormFieldDef, 'type' | 'options' | 'emptyOptionLabel'>,
): FormFieldOption[] {
  const options = (field.options ?? []).map((option) => ({ ...option }))
  const label = field.emptyOptionLabel?.trim() ?? ''
  const single = field.type === 'select' || field.type === 'radio'
  if (!single || !label) return options
  return [{ value: '', label }, ...options.filter((option) => option.value !== '')]
}

function defaultOptions(): FormFieldOption[] {
  return [
    { value: 'option_a', label: 'Option A' },
    { value: 'option_b', label: 'Option B' },
  ]
}

function normalizeComputed(raw: unknown): FormComputedConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const row = raw as Record<string, unknown>
  const expression = typeof row.expression === 'string' ? row.expression.trim() : ''
  if (!expression) return undefined
  const precision =
    typeof row.precision === 'number' && Number.isFinite(row.precision)
      ? Math.max(0, Math.min(8, Math.floor(row.precision)))
      : undefined
  return precision != null ? { expression, precision } : { expression }
}

function normalizeValidateExpr(raw: unknown): FormValidateExpr | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const row = raw as Record<string, unknown>
  const expression = typeof row.expression === 'string' ? row.expression.trim() : ''
  if (!expression) return undefined
  const message =
    typeof row.message === 'string' && row.message.trim() ? row.message.trim() : undefined
  return message ? { expression, message } : { expression }
}

function normalizeNumberBounds(raw: unknown): FormNumberBounds | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const row = raw as Record<string, unknown>
  const bounds: FormNumberBounds = {}
  if (typeof row.min === 'number' && Number.isFinite(row.min)) bounds.min = row.min
  if (typeof row.max === 'number' && Number.isFinite(row.max)) bounds.max = row.max
  if (typeof row.minExpr === 'string' && row.minExpr.trim()) bounds.minExpr = row.minExpr.trim()
  if (typeof row.maxExpr === 'string' && row.maxExpr.trim()) bounds.maxExpr = row.maxExpr.trim()
  if (
    bounds.min == null &&
    bounds.max == null &&
    !bounds.minExpr &&
    !bounds.maxExpr
  ) {
    return undefined
  }
  return bounds
}

function normalizeStringConstraints(raw: unknown): FormStringConstraints | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const row = raw as Record<string, unknown>
  const out: FormStringConstraints = {}
  if (typeof row.minLength === 'number' && Number.isFinite(row.minLength) && row.minLength >= 0) {
    out.minLength = Math.floor(row.minLength)
  }
  if (typeof row.maxLength === 'number' && Number.isFinite(row.maxLength) && row.maxLength >= 0) {
    out.maxLength = Math.floor(row.maxLength)
  }
  if (typeof row.pattern === 'string' && row.pattern.trim()) {
    out.pattern = row.pattern.trim()
  }
  if (typeof row.patternMessage === 'string' && row.patternMessage.trim()) {
    out.patternMessage = row.patternMessage.trim()
  }
  if (
    out.minLength == null &&
    out.maxLength == null &&
    !out.pattern &&
    !out.patternMessage
  ) {
    return undefined
  }
  if (
    out.minLength != null &&
    out.maxLength != null &&
    out.maxLength < out.minLength
  ) {
    out.maxLength = out.minLength
  }
  return out
}

/** Hard ceiling — keep in sync with FORM_FILE_HARD_MAX_BYTES / next.config bodySizeLimit. */
const FORM_UPLOAD_HARD_MAX_BYTES = 10 * 1024 * 1024

function sanitizeFormAccept(raw: string): string {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((token) => {
      const lower = token.toLowerCase()
      return lower !== 'image/svg+xml' && lower !== '.svg' && lower !== '.svgz'
    })
    .map((token) => (token.toLowerCase() === 'image/*' ? 'image/png,image/jpeg,image/gif,image/webp' : token))
    .join(',')
}

function normalizeFileUpload(raw: unknown): FormFileUploadConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const row = raw as Record<string, unknown>
  const out: FormFileUploadConfig = {}
  if (typeof row.accept === 'string' && row.accept.trim()) {
    const accept = sanitizeFormAccept(row.accept)
    if (accept) out.accept = accept
  }
  if (
    typeof row.maxSizeBytes === 'number' &&
    Number.isFinite(row.maxSizeBytes) &&
    row.maxSizeBytes > 0
  ) {
    out.maxSizeBytes = Math.min(Math.floor(row.maxSizeBytes), FORM_UPLOAD_HARD_MAX_BYTES)
  }
  if (!out.accept && out.maxSizeBytes == null) return undefined
  return out
}

const STRING_CONSTRAINT_TYPES = new Set<FormFieldType>([
  'text',
  'email',
  'textarea',
  'tel',
  'url',
  'hidden',
])

function normalizeEmailNotify(raw: unknown): FormEmailNotifyConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const row = raw as Record<string, unknown>
  const cfg: FormEmailNotifyConfig = {}
  if (row.notifyAdmin === true) cfg.notifyAdmin = true
  if (row.notifyRespondent === true) cfg.notifyRespondent = true
  if (typeof row.respondentEmailField === 'string' && row.respondentEmailField.trim()) {
    cfg.respondentEmailField = slugifyName(row.respondentEmailField)
  }
  if (Array.isArray(row.adminEmails)) {
    const emails = row.adminEmails
      .map((e) => (typeof e === 'string' ? e.trim() : ''))
      .filter(Boolean)
    if (emails.length) cfg.adminEmails = emails
  }
  if (typeof row.adminSubject === 'string' && row.adminSubject.trim()) {
    cfg.adminSubject = row.adminSubject.trim()
  }
  if (typeof row.respondentSubject === 'string' && row.respondentSubject.trim()) {
    cfg.respondentSubject = row.respondentSubject.trim()
  }
  if (
    !cfg.notifyAdmin &&
    !cfg.notifyRespondent &&
    !cfg.adminEmails &&
    !cfg.adminSubject &&
    !cfg.respondentSubject &&
    !cfg.respondentEmailField
  ) {
    return undefined
  }
  return cfg
}

export function normalizeFormSections(
  raw: unknown,
  fields: FormFieldDef[],
): FormSectionDef[] {
  const names = fields.map((f) => f.name)
  const nameSet = new Set(names)
  if (Array.isArray(raw) && raw.length > 0) {
    const sections: FormSectionDef[] = []
    const assigned = new Set<string>()
    for (const entry of raw) {
      if (!entry || typeof entry !== 'object') continue
      const row = entry as Record<string, unknown>
      const id =
        typeof row.id === 'string' && row.id.trim() ? row.id.trim() : newSectionId()
      const label =
        typeof row.label === 'string' && row.label.trim() ? row.label.trim() : 'Section'
      const rows = normalizeSectionRows(row.rows, row.fieldNames, nameSet, assigned)
      const width =
        row.width != null && Number.isFinite(Number(row.width))
          ? clampGridWidth(row.width, LAYOUT_WIDTH_FULL)
          : undefined
      sections.push(width != null ? { id, label, rows, width } : { id, label, rows })
    }
    const orphan = names.filter((n) => !assigned.has(n))
    if (sections.length === 0) {
      return ensureFormSectionsEmptyRows([
        {
          id: 'sec_main',
          label: 'Fields',
          rows: names.map((n) => createRowDraft(n)),
        },
      ])
    }
    return ensureFormSectionsEmptyRows(appendOrphanFieldRows(sections, orphan))
  }
  return ensureFormSectionsEmptyRows([
    {
      id: 'sec_main',
      label: 'Fields',
      rows: names.map((n) => createRowDraft(n)),
    },
  ])
}

export function normalizeFormFields(raw: unknown): FormFieldDef[] {
  if (!Array.isArray(raw) || raw.length === 0) return []

  const fields: FormFieldDef[] = []
  const seen = new Set<string>()
  const seenUnique = new Set<string>()

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const row = entry as Record<string, unknown>
    const name = typeof row.name === 'string' ? slugifyName(row.name) : ''
    if (!name || seen.has(name)) continue
    if (RESERVED_NAMES.has(name) || name.startsWith('_')) continue

    const uniqueKey = resolveFormFieldUniqueKey({
      name,
      uniqueKey: typeof row.uniqueKey === 'string' ? row.uniqueKey : undefined,
    })
    if (uniqueKey && seenUnique.has(uniqueKey)) continue

    seen.add(name)
    if (uniqueKey) seenUnique.add(uniqueKey)

    const type: FormFieldType = isFormFieldType(row.type) ? row.type : 'text'
    const field: FormFieldDef = {
      id: typeof row.id === 'string' && row.id.trim() ? row.id.trim() : newFieldId(),
      name,
      label: typeof row.label === 'string' && row.label.trim() ? row.label.trim() : name,
      type,
      required: row.required !== false,
      placeholder: typeof row.placeholder === 'string' ? row.placeholder : '',
    }
    if (uniqueKey) field.uniqueKey = uniqueKey
    const accessTags = accessTagsForStorage({ accessTags: row.accessTags })
    if (accessTags) field.accessTags = accessTags
    if (typeof row.description === 'string' && row.description.trim()) {
      field.description = row.description.trim()
    }
    if (typeof row.defaultValue === 'string') {
      field.defaultValue = row.defaultValue
    }
    if (OPTION_TYPES.has(type)) {
      const normalized = normalizeOptions(row.options)
      if (type === 'select' || type === 'radio') {
        const fromList = normalized?.find((option) => option.value === '')?.label.trim() ?? ''
        const fromSetting =
          typeof row.emptyOptionLabel === 'string' ? row.emptyOptionLabel.trim() : ''
        const label = fromSetting || fromList
        const rest = (normalized ?? []).filter((option) => option.value !== '')
        field.options = rest.length ? rest : label ? [] : defaultOptions()
        if (label) field.emptyOptionLabel = label
      } else {
        field.options = normalized ?? defaultOptions()
      }
    }
    if (type === 'checkbox') {
      const priceAmount = parsePriceAmount(row.priceAmount)
      if (priceAmount != null) field.priceAmount = priceAmount
    }
    if (type === 'checkbox' || type === 'checkbox-group' || type === 'file') {
      field.required = row.required === true
    }
    if (type === 'hidden') {
      field.required = false
      if (field.defaultValue == null) field.defaultValue = ''
    }
    if (type === 'captcha') {
      // Challenge is enforced via Turnstile token, not a field value.
      field.required = false
      field.options = undefined
      field.computed = undefined
      field.upload = undefined
      field.stringConstraints = undefined
      field.defaultValue = undefined
      field.placeholder = ''
    }
    if (type === 'computed') {
      field.required = false
      field.computed = normalizeComputed(row.computed) ?? {
        expression: '0',
        precision: 2,
      }
    }
    if (isDateTimeFieldType(type)) {
      const constraints = normalizeDateTimeConstraints(type, row.constraints)
      if (constraints) field.constraints = constraints
    }
    if (STRING_CONSTRAINT_TYPES.has(type)) {
      const stringConstraints = normalizeStringConstraints(row.stringConstraints)
      if (stringConstraints) field.stringConstraints = stringConstraints
    }
    if (type === 'file') {
      const upload = normalizeFileUpload(row.upload)
      if (upload) field.upload = upload
    }
    const logic = normalizeFieldLogic(row.logic)
    if (logic) field.logic = logic
    const validateExpr = normalizeValidateExpr(row.validateExpr)
    if (validateExpr) field.validateExpr = validateExpr
    if (type === 'number' || type === 'computed') {
      const numberBounds = normalizeNumberBounds(row.numberBounds)
      if (numberBounds) field.numberBounds = numberBounds
    }
    fields.push(field)
  }

  return fields
}

/** Legacy SF-48 default: contact triad when inline fields empty. */
export function defaultFormFields(): FormFieldDef[] {
  return fieldsForPreset('contact')
}

export function emptyFormDefinitionDocument(
  preset: FormPresetId = 'blank',
): FormDefinitionDocument {
  const meta = defaultMessagesForPreset(preset)
  const fields = fieldsForPreset(preset)
  return {
    version: 1,
    preset,
    title: meta.title,
    description: meta.description,
    fields,
    sections: normalizeFormSections(undefined, fields),
    schema: fieldsToJsonSchema(fields, {
      title: meta.title,
      description: meta.description,
    }),
    schemaDirty: false,
    successMessage: meta.successMessage,
    submitLabel: meta.submitLabel,
    useSiteCaptchaDefault: true,
  }
}

export function normalizeFormDefinitionDocument(raw: unknown): FormDefinitionDocument {
  const base = emptyFormDefinitionDocument('blank')
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base

  const obj = raw as Record<string, unknown>
  const preset: FormPresetId = isFormPresetId(obj.preset) ? obj.preset : 'blank'
  const fields = normalizeFormFields(obj.fields)
  const sections = normalizeFormSections(obj.sections, fields)
  const title =
    typeof obj.title === 'string' && obj.title.trim()
      ? obj.title.trim()
      : defaultMessagesForPreset(preset).title
  const description =
    typeof obj.description === 'string' ? obj.description.trim() : undefined
  const schemaDirty = obj.schemaDirty === true
  const schema = schemaDirty
    ? normalizeFormJsonSchema(obj.schema, fields)
    : syncSchemaFromFields(fields, undefined, { title, description })
  const emailNotify = normalizeEmailNotify(obj.emailNotify)
  const successRedirectUrl = normalizeSuccessRedirectUrl(obj.successRedirectUrl)

  return {
    version: 1,
    preset,
    title,
    description,
    fields,
    sections,
    schema,
    schemaDirty,
    successMessage:
      typeof obj.successMessage === 'string' && obj.successMessage.trim()
        ? obj.successMessage.trim()
        : defaultMessagesForPreset(preset).successMessage,
    ...(successRedirectUrl ? { successRedirectUrl } : {}),
    submitLabel:
      typeof obj.submitLabel === 'string' && obj.submitLabel.trim()
        ? obj.submitLabel.trim()
        : defaultMessagesForPreset(preset).submitLabel,
    useSiteCaptchaDefault: obj.useSiteCaptchaDefault !== false,
    emailNotify,
  }
}

export function parseFormDefinitionJson(raw: string): FormDefinitionDocument {
  try {
    return normalizeFormDefinitionDocument(JSON.parse(raw) as unknown)
  } catch {
    return emptyFormDefinitionDocument('contact')
  }
}

export function serializeFormDefinitionDocument(doc: FormDefinitionDocument): string {
  const normalized = normalizeFormDefinitionDocument(doc)
  return JSON.stringify(normalized)
}

export function slugifyFormId(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
  return slug || `form-${Date.now().toString(36)}`
}

export { DEFAULT_CONTACT_FORM_ID }

const FIELD_DRAFT_LABELS: Partial<Record<FormFieldType, string>> = {
  email: 'Email',
  textarea: 'Message',
  tel: 'Phone',
  url: 'URL',
  datetime: 'Date & time',
  date: 'Date',
  time: 'Time',
  radio: 'Radio',
  'checkbox-group': 'Choices',
  computed: 'Computed',
  select: 'Select',
  checkbox: 'Checkbox',
  file: 'Attachment',
  hidden: 'Hidden',
  captcha: 'Captcha',
}

/** True when the definition places a captcha field on the canvas. */
export function formHasCaptchaField(fields: FormFieldDef[]): boolean {
  return fields.some((f) => f.type === 'captcha')
}

export function createFieldDraft(type: FormFieldType = 'text'): FormFieldDef {
  const id = newFieldId()
  const baseName =
    type === 'textarea'
      ? 'message'
      : type === 'email'
        ? 'email'
        : type === 'datetime'
          ? 'datetime'
          : type === 'checkbox-group'
            ? 'choices'
            : type === 'file'
              ? 'attachment'
              : type === 'captcha'
                ? 'captcha'
                : type
  const draft: FormFieldDef = {
    id,
    name: `${baseName}_${id.slice(-4)}`,
    label: FIELD_DRAFT_LABELS[type] ?? type.charAt(0).toUpperCase() + type.slice(1),
    type,
    required:
      type !== 'checkbox' &&
      type !== 'checkbox-group' &&
      type !== 'computed' &&
      type !== 'file' &&
      type !== 'hidden' &&
      type !== 'captcha',
    placeholder: '',
  }
  if (OPTION_TYPES.has(type)) {
    draft.options = defaultOptions()
  }
  if (type === 'computed') {
    draft.computed = { expression: '0', precision: 2 }
  }
  if (type === 'hidden') {
    draft.defaultValue = ''
  }
  if (type === 'file') {
    draft.upload = {
      accept: 'image/png,image/jpeg,image/gif,image/webp,application/pdf',
      maxSizeBytes: FORM_UPLOAD_HARD_MAX_BYTES,
    }
  }
  return draft
}

export function createSectionDraft(
  label = 'Section',
  width: number = LAYOUT_WIDTH_FULL,
): FormSectionDef {
  return {
    id: newSectionId(),
    label,
    rows: [],
    width: clampGridWidth(width, LAYOUT_WIDTH_FULL),
  }
}

export { sectionFieldNames }
