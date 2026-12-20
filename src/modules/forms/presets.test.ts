import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'

import {
  addFormPresetListener,
  clearFormPresetRegistrations,
  getRegisteredFormPreset,
  registerFormPreset,
  runFormPresetOnSubmitted,
} from './preset-registry'
import {
  defaultMessagesForPreset,
  fieldsForPreset,
  FORM_PRESETS,
  getFormPresetMeta,
  isFormPresetCategoryId,
  isFormPresetId,
  isProtectedFormDefinitionId,
  listFormPresetMetas,
  presetSeedFields,
} from './presets'
import { emptyFormDefinitionDocument, formFieldChoices, normalizeFormFields } from './definition'
import { fieldsToJsonSchema } from './schema-json'
import type { FormPresetId } from './types'

afterEach(() => {
  clearFormPresetRegistrations()
})

const REAL_PRESETS: FormPresetId[] = [
  'contact',
  'survey',
  'event-registration',
  'voting',
  'ticket',
  'profile',
]

describe('form presets (non-stub seeds)', () => {
  it('marks survey / event-registration / voting as real (no stub flag)', () => {
    for (const id of ['survey', 'event-registration', 'voting'] as const) {
      const meta = getFormPresetMeta(id)
      assert.equal(meta.stub, undefined)
      assert.ok(!FORM_PRESETS.find((p) => p.id === id)?.stub)
    }
  })

  it('exposes every built-in id in admin list + isFormPresetId', () => {
    const ids = listFormPresetMetas().map((p) => p.id)
    for (const id of REAL_PRESETS) {
      assert.ok(ids.includes(id))
      assert.equal(isFormPresetId(id), true)
    }
    assert.equal(isFormPresetId('not-a-preset'), false)
  })

  it('isFormPresetCategoryId accepts known categories only', () => {
    assert.equal(isFormPresetCategoryId('events'), true)
    assert.equal(isFormPresetCategoryId('profiles'), true)
    assert.equal(isFormPresetCategoryId('onboarding'), true)
    assert.equal(isFormPresetCategoryId('general'), true)
    assert.equal(isFormPresetCategoryId('support'), true)
    assert.equal(isFormPresetCategoryId('all'), false)
    assert.equal(isFormPresetCategoryId('unknown'), false)
  })

  it('protects contact, event-registration, profile, onboarding training-points, and ads-advertiser ids', () => {
    assert.equal(isProtectedFormDefinitionId('contact'), true)
    assert.equal(isProtectedFormDefinitionId('event-registration'), true)
    assert.equal(isProtectedFormDefinitionId('profile'), true)
    assert.equal(isProtectedFormDefinitionId('onboarding-training-points'), true)
    assert.equal(isProtectedFormDefinitionId('ads-advertiser'), true)
    assert.equal(isProtectedFormDefinitionId('survey'), false)
  })

  it('onboarding-training-points seed: 14 section selects + notes under onboarding category', () => {
    const fields = fieldsForPreset('onboarding-training-points')
    assert.equal(getFormPresetMeta('onboarding-training-points').category, 'onboarding')
    assert.equal(fields.length, 28)
    const byName = Object.fromEntries(fields.map((f) => [f.name, f]))
    assert.equal(byName.s01?.type, 'select')
    assert.equal(byName.s01?.required, false)
    assert.equal(byName.s01?.label, 'Vehicle walkaround')
    assert.ok(byName.s01?.options?.some((o) => o.value === 'shown'))
    assert.ok(byName.s01?.options?.some((o) => o.value === 'practiced'))
    assert.ok(byName.s01?.options?.some((o) => o.value === 'independent'))
    assert.equal(byName.s01_note?.type, 'text')
    assert.equal(byName.s14?.label, 'Depot return')
    assert.equal(byName.s14_note?.name, 's14_note')
  })

  it('profile seed: snake_case names matching Profiles registry', () => {
    const fields = fieldsForPreset('profile')
    const byName = Object.fromEntries(fields.map((f) => [f.name, f]))
    assert.equal(byName.display_name?.required, true)
    assert.equal(byName.handle?.required, true)
    assert.equal(byName.avatar?.required, true)
    assert.equal(byName.bio?.type, 'textarea')
    assert.equal(byName.birth_date?.type, 'date')
    assert.equal(byName.gender?.type, 'select')
    assert.equal(byName.gender?.emptyOptionLabel, 'Prefer not to say')
    assert.equal(byName.bio?.required, false)
    assert.equal(getFormPresetMeta('profile').category, 'profiles')
  })

  it('survey seed: rating radio, topics group, feedback textarea', () => {
    const fields = fieldsForPreset('survey')
    const byName = Object.fromEntries(fields.map((f) => [f.name, f]))
    assert.equal(byName.rating?.type, 'radio')
    assert.ok((byName.rating?.options?.length ?? 0) >= 3)
    assert.equal(byName.topics?.type, 'checkbox-group')
    assert.equal(byName.feedback?.type, 'textarea')
    assert.ok(byName.feedback?.stringConstraints?.minLength)
    assert.equal(byName.feedback?.required, true)
  })

  it('event-registration seed: guests bounds, attendance, hidden event_id', () => {
    const fields = fieldsForPreset('event-registration')
    const byName = Object.fromEntries(fields.map((f) => [f.name, f]))
    assert.equal(byName.name?.required, true)
    assert.equal(byName.email?.type, 'email')
    assert.equal(byName.guests?.type, 'number')
    assert.equal(byName.guests?.numberBounds?.min, 1)
    assert.equal(byName.attendance?.type, 'select')
    assert.equal(byName.event_id?.type, 'hidden')
  })

  it('voting seed: required radio choice + hidden poll_id', () => {
    const fields = fieldsForPreset('voting')
    const byName = Object.fromEntries(fields.map((f) => [f.name, f]))
    assert.equal(byName.choice?.type, 'radio')
    assert.equal(byName.choice?.required, true)
    assert.ok((byName.choice?.options?.length ?? 0) >= 2)
    assert.equal(byName.poll_id?.type, 'hidden')
  })

  it('create-from-preset builds a schema-ready definition document', () => {
    for (const preset of REAL_PRESETS) {
      const seed = presetSeedFields(preset)
      assert.equal(seed.preset, preset)
      assert.ok(seed.fields.length > 0)
      const doc = emptyFormDefinitionDocument(preset)
      assert.equal(doc.preset, preset)
      assert.equal(doc.fields.length, seed.fields.length)
      assert.ok(doc.schema.properties)
      const schema = fieldsToJsonSchema(doc.fields, { title: doc.title })
      assert.equal(schema.type, 'object')
      for (const field of doc.fields) {
        if (field.type === 'captcha') continue
        assert.ok(
          schema.properties[field.name],
          `${preset} schema missing ${field.name}`,
        )
      }
      const messages = defaultMessagesForPreset(preset)
      assert.ok(messages.title)
      assert.ok(messages.submitLabel)
      assert.ok(!/stub/i.test(messages.description))
    }
  })
})

describe('registerFormPreset + onSubmitted', () => {
  it('overlays seed fields and messages for a built-in id', () => {
    registerFormPreset({
      id: 'survey',
      label: 'Club survey',
      description: 'Overlay description',
      seedFields: [
        { name: 'score', label: 'Score', type: 'number', required: true },
      ],
      messages: { title: 'Club survey', submitLabel: 'Send score' },
    })
    assert.equal(getFormPresetMeta('survey').label, 'Club survey')
    assert.equal(fieldsForPreset('survey').map((f) => f.name).join(','), 'score')
    assert.equal(defaultMessagesForPreset('survey').submitLabel, 'Send score')
    assert.equal(getRegisteredFormPreset('survey')?.label, 'Club survey')
  })

  it('invokes onSubmitted with submission context', async () => {
    const seen: string[] = []
    registerFormPreset({
      id: 'event-registration',
      label: 'Event registration',
      onSubmitted: async (ctx) => {
        seen.push(`${ctx.presetId}:${ctx.submissionId}:${ctx.payload.name}`)
      },
    })
    await runFormPresetOnSubmitted({
      presetId: 'event-registration',
      definitionId: 'evt-1',
      formKey: 'slot',
      submissionId: 'sub-9',
      userId: null,
      payload: { name: 'Ada' },
    })
    assert.deepEqual(seen, ['event-registration:sub-9:Ada'])
  })

  it('no-ops when preset has no onSubmitted registration', async () => {
    await runFormPresetOnSubmitted({
      presetId: 'voting',
      definitionId: null,
      formKey: 'k',
      submissionId: 's',
      userId: null,
      payload: {},
    })
  })

  it('runs a listener and keeps the owner redirect (Events checkout)', async () => {
    const seen: string[] = []
    registerFormPreset({
      id: 'event-registration',
      label: 'Event registration',
      onSubmitted: async () => ({ redirectUrl: '/en/checkout/order-1', message: 'Pay' }),
    })
    addFormPresetListener('event-registration', async () => {
      seen.push('listener')
      return { redirectUrl: '/hijack', message: 'nope' }
    })
    const result = await runFormPresetOnSubmitted({
      presetId: 'event-registration',
      definitionId: 'evt-1',
      formKey: 'slot',
      submissionId: 'sub-9',
      userId: null,
      payload: { name: 'Ada' },
    })
    assert.deepEqual(seen, ['listener'])
    assert.equal(result?.redirectUrl, '/en/checkout/order-1')
    assert.equal(result?.message, 'Pay')
  })

  it('skips listeners when the owner throws and swallows a listener throw', async () => {
    const seen: string[] = []
    registerFormPreset({
      id: 'event-registration',
      label: 'Event registration',
      onSubmitted: async () => {
        throw new Error('owner failed')
      },
    })
    addFormPresetListener('event-registration', async () => {
      seen.push('listener')
    })
    await assert.rejects(
      () =>
        runFormPresetOnSubmitted({
          presetId: 'event-registration',
          definitionId: null,
          formKey: 'k',
          submissionId: 's',
          userId: null,
          payload: {},
        }),
      /owner failed/,
    )
    assert.deepEqual(seen, [])

    clearFormPresetRegistrations()
    const errors: unknown[] = []
    const original = console.error
    console.error = (...args: unknown[]) => {
      errors.push(args)
    }
    try {
      registerFormPreset({
        id: 'event-registration',
        label: 'Event registration',
        onSubmitted: async () => ({ redirectUrl: '/en/checkout/order-1' }),
      })
      addFormPresetListener('event-registration', async () => {
        throw new Error('listener failed')
      })
      const result = await runFormPresetOnSubmitted({
        presetId: 'event-registration',
        definitionId: null,
        formKey: 'k',
        submissionId: 's',
        userId: null,
        payload: {},
      })
      assert.equal(result?.redirectUrl, '/en/checkout/order-1')
      assert.equal(errors.length, 1)
    } finally {
      console.error = original
    }
  })
})

describe('form select blank options', () => {
  it('keeps a labeled blank choice as the empty-option setting', () => {
    const fields = normalizeFormFields([
      {
        name: 'gender',
        label: 'Gender',
        type: 'select',
        options: [
          { value: '', label: 'Prefer not to say' },
          { value: '', label: '' },
          { value: 'female', label: 'Female' },
          { value: 'male', label: 'Male' },
        ],
      },
    ])
    assert.equal(fields[0]?.emptyOptionLabel, 'Prefer not to say')
    const choices = formFieldChoices(fields[0]!)
    assert.equal(choices[0]?.value, '')
    assert.equal(choices[0]?.label, 'Prefer not to say')
    assert.equal(
      choices.some((option) => option.value === '' && option.label === ''),
      false,
    )
    assert.deepEqual(
      choices.filter((option) => option.value !== '').map((option) => option.value),
      ['female', 'male'],
    )

    const fromSetting = normalizeFormFields([
      {
        name: 'gender',
        label: 'Gender',
        type: 'select',
        emptyOptionLabel: '  Prefer not to say  ',
        options: [{ value: 'female', label: 'Female' }],
      },
    ])
    assert.equal(formFieldChoices(fromSetting[0]!)[0]?.value, '')
    assert.equal(fromSetting[0]?.emptyOptionLabel, 'Prefer not to say')
  })
})
