/**
 * Support kind Forms field seeds (Support S2).
 * Forms owns the fields. Support stores the definition id on the kind.
 * Category / preset: ticket (support). Does not update an existing definition.
 */

import {
  createRowDraft,
  emptyFormDefinitionDocument,
  fieldsToJsonSchema,
  type FormDefinitionDocument,
  type FormFieldDef,
} from '@/modules/forms/api'

import { SUPPORT_KIND_FORM_IDS } from './kinds-seed'

const IMAGE_UPLOAD = {
  accept: 'image/png,image/jpeg,image/webp',
  maxSizeBytes: 5 * 1024 * 1024,
} as const

const FILE_UPLOAD = {
  accept: 'image/png,image/jpeg,image/webp,application/pdf',
  maxSizeBytes: 5 * 1024 * 1024,
} as const

function photoFields(count: number): FormFieldDef[] {
  const fields: FormFieldDef[] = []
  for (let i = 1; i <= count; i += 1) {
    fields.push({
      id: `sf_photo_${i}`,
      name: `photo_${i}`,
      label: `Photo ${i} (optional)`,
      type: 'file',
      required: false,
      upload: { ...IMAGE_UPLOAD },
    })
  }
  return fields
}

function vehicleFaultFields(): FormFieldDef[] {
  return [
    {
      id: 'sf_vf_vehicle',
      name: 'vehicle',
      label: 'Vehicle',
      type: 'text',
      required: true,
      stringConstraints: { maxLength: 120 },
    },
    {
      id: 'sf_vf_type',
      name: 'type',
      label: 'Type',
      type: 'select',
      required: true,
      options: [
        { value: 'missing_phone', label: 'Missing phone' },
        { value: 'faulty_phone', label: 'Faulty phone' },
        { value: 'missing_fuel_card', label: 'Missing fuel card' },
        { value: 'check_engine', label: 'Check engine' },
        { value: 'accident', label: 'Accident' },
        { value: 'other', label: 'Other' },
        { value: 'washer_fluid', label: 'Washer fluid' },
        { value: 'wiper', label: 'Wiper' },
        { value: 'tire_wear', label: 'Tire wear' },
        { value: 'adblue', label: 'AdBlue' },
        { value: 'supply_other', label: 'Supply — other' },
      ],
    },
    {
      id: 'sf_vf_note',
      name: 'note',
      label: 'Note',
      type: 'textarea',
      required: true,
      stringConstraints: { maxLength: 5000 },
    },
    ...photoFields(8),
  ]
}

function damageFields(): FormFieldDef[] {
  return [
    {
      id: 'sf_dmg_vehicle',
      name: 'vehicle',
      label: 'Vehicle',
      type: 'text',
      required: true,
      stringConstraints: { maxLength: 120 },
    },
    {
      id: 'sf_dmg_shift',
      name: 'shift',
      label: 'Shift',
      type: 'text',
      required: true,
      stringConstraints: { maxLength: 120 },
    },
    {
      id: 'sf_dmg_date',
      name: 'date',
      label: 'Date',
      type: 'date',
      required: true,
    },
    {
      id: 'sf_dmg_amount',
      name: 'amount',
      label: 'Amount',
      type: 'text',
      required: true,
      stringConstraints: { maxLength: 40 },
    },
    {
      id: 'sf_dmg_report',
      name: 'report',
      label: 'Report',
      type: 'file',
      required: true,
      upload: { ...FILE_UPLOAD },
    },
    {
      id: 'sf_dmg_photo',
      name: 'photo',
      label: 'Photo',
      type: 'file',
      required: true,
      upload: { ...IMAGE_UPLOAD },
    },
  ]
}

function workProblemFields(): FormFieldDef[] {
  return [
    {
      id: 'sf_wp_note',
      name: 'note',
      label: 'Note',
      type: 'textarea',
      required: true,
      stringConstraints: { maxLength: 5000 },
    },
    ...photoFields(8),
  ]
}

function delayReportFields(): FormFieldDef[] {
  return [
    {
      id: 'sf_dr_depot',
      name: 'depot',
      label: 'Depot',
      type: 'text',
      required: true,
      stringConstraints: { maxLength: 120 },
    },
    {
      id: 'sf_dr_cargo',
      name: 'cargo_id',
      label: 'Cargo id',
      type: 'text',
      required: true,
      stringConstraints: { maxLength: 120 },
    },
    {
      id: 'sf_dr_customer',
      name: 'customer',
      label: 'Customer',
      type: 'text',
      required: true,
      stringConstraints: { maxLength: 160 },
    },
    {
      id: 'sf_dr_minutes',
      name: 'minutes',
      label: 'Minutes',
      type: 'number',
      required: true,
      numberBounds: { min: 1, max: 1440 },
    },
    {
      id: 'sf_dr_reason',
      name: 'reason',
      label: 'Reason',
      type: 'textarea',
      required: true,
      stringConstraints: { maxLength: 5000 },
    },
  ]
}

function shiftChangeFields(): FormFieldDef[] {
  return [
    {
      id: 'sf_sc_shift',
      name: 'shift',
      label: 'Shift',
      type: 'text',
      required: true,
      stringConstraints: { maxLength: 120 },
    },
    {
      id: 'sf_sc_kind',
      name: 'kind',
      label: 'Kind',
      type: 'select',
      required: true,
      options: [
        { value: 'drop', label: 'Drop' },
        { value: 'handoff', label: 'Handoff' },
      ],
    },
    {
      id: 'sf_sc_target',
      name: 'target_driver',
      label: 'Target driver',
      type: 'text',
      required: true,
      stringConstraints: { maxLength: 160 },
    },
    {
      id: 'sf_sc_reason',
      name: 'reason',
      label: 'Reason',
      type: 'textarea',
      required: true,
      stringConstraints: { maxLength: 5000 },
    },
  ]
}

function workwearFields(): FormFieldDef[] {
  return [
    {
      id: 'sf_ww_category',
      name: 'category',
      label: 'Category',
      type: 'select',
      required: true,
      options: [
        { value: 'clothing', label: 'Clothing' },
        { value: 'equipment', label: 'Equipment' },
      ],
    },
    {
      id: 'sf_ww_item',
      name: 'item',
      label: 'Item',
      type: 'text',
      required: true,
      stringConstraints: { maxLength: 160 },
    },
    {
      id: 'sf_ww_size',
      name: 'size',
      label: 'Size',
      type: 'text',
      required: true,
      stringConstraints: { maxLength: 40 },
    },
    {
      id: 'sf_ww_qty',
      name: 'quantity',
      label: 'Quantity',
      type: 'number',
      required: true,
      defaultValue: '1',
      numberBounds: { min: 1 },
    },
  ]
}

function generalFields(): FormFieldDef[] {
  return [
    {
      id: 'sf_gen_note',
      name: 'note',
      label: 'Note',
      type: 'textarea',
      required: true,
      stringConstraints: { maxLength: 5000 },
    },
  ]
}

export type SupportKindFormSeed = {
  id: string
  title: string
  fields: FormFieldDef[]
}

/** Stable definition seeds keyed by kind key. */
export const SUPPORT_KIND_FORM_SEEDS: ReadonlyArray<SupportKindFormSeed & { kindKey: string }> = [
  {
    kindKey: 'vehicle_fault',
    id: SUPPORT_KIND_FORM_IDS.vehicle_fault,
    title: 'Vehicle fault',
    fields: vehicleFaultFields(),
  },
  {
    kindKey: 'damage',
    id: SUPPORT_KIND_FORM_IDS.damage,
    title: 'Damage',
    fields: damageFields(),
  },
  {
    kindKey: 'work_problem',
    id: SUPPORT_KIND_FORM_IDS.work_problem,
    title: 'Work problem',
    fields: workProblemFields(),
  },
  {
    kindKey: 'delay_report',
    id: SUPPORT_KIND_FORM_IDS.delay_report,
    title: 'Delay report',
    fields: delayReportFields(),
  },
  {
    kindKey: 'shift_change',
    id: SUPPORT_KIND_FORM_IDS.shift_change,
    title: 'Shift change',
    fields: shiftChangeFields(),
  },
  {
    kindKey: 'workwear',
    id: SUPPORT_KIND_FORM_IDS.workwear,
    title: 'Workwear request',
    fields: workwearFields(),
  },
  {
    kindKey: 'general',
    id: SUPPORT_KIND_FORM_IDS.general,
    title: 'General question',
    fields: generalFields(),
  },
]

/** Build a ticket-preset definition document with the kind's fields. */
export function buildSupportKindFormDocument(
  title: string,
  fields: FormFieldDef[],
): FormDefinitionDocument {
  const base = emptyFormDefinitionDocument('ticket')
  const sections = [
    {
      id: 'sec_main',
      label: '',
      rows: fields.map((field) => createRowDraft(field.name)),
    },
  ]
  return {
    ...base,
    title,
    description: '',
    fields,
    sections,
    schema: fieldsToJsonSchema(fields, { title }),
    schemaDirty: false,
  }
}

export function supportKindFormSeedById(formId: string): SupportKindFormSeed | null {
  const id = formId.trim()
  const row = SUPPORT_KIND_FORM_SEEDS.find((seed) => seed.id === id)
  return row
    ? { id: row.id, title: row.title, fields: row.fields.map((f) => ({ ...f })) }
    : null
}
