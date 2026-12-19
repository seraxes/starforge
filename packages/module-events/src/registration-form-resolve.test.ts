import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildEventCategoryKey,
  contentLocaleFileRefForKey,
  parseContentLocaleKey,
} from '@/core/i18n/content-locale-keys'
import { DEFAULT_EVENT_REGISTRATION_FORM_ID } from '@/modules/forms/api'

import { resolveEventRegistrationFormId } from './registration-form-resolve'
import {
  decideEventRegisterOpensForm,
  decideEventRegistrationSilent,
  eventRegistrationFormHasExtraFields,
} from './registration-form-silent'

test('event category locale keys parse to the events owner file', () => {
  const key = buildEventCategoryKey('cat-1', 'title')
  assert.equal(key, 'events.category.cat-1.title')
  const parsed = parseContentLocaleKey(key)
  assert.equal(parsed?.kind, 'events-category')
  if (parsed?.kind === 'events-category') {
    assert.equal(parsed.categoryId, 'cat-1')
    assert.equal(parsed.field, 'title')
  }
  assert.deepEqual(contentLocaleFileRefForKey(key), {
    scope: 'events',
    ownerId: 'cat-1',
  })
  assert.equal(parseContentLocaleKey('events.category.cat-1.milsim'), null)
})

test('registration form resolves event, then category, then the shared form', () => {
  assert.equal(
    resolveEventRegistrationFormId({
      eventFormId: 'event-form',
      categoryFormId: 'category-form',
    }),
    'event-form',
  )
  assert.equal(
    resolveEventRegistrationFormId({
      eventFormId: '  ',
      categoryFormId: 'category-form',
    }),
    'category-form',
  )
  assert.equal(
    resolveEventRegistrationFormId({ eventFormId: '', categoryFormId: '' }),
    DEFAULT_EVENT_REGISTRATION_FORM_ID,
  )
})

const basicFields = [
  { name: 'name', type: 'text', required: true },
  { name: 'email', type: 'email', required: true },
  { name: 'phone', type: 'tel', required: false },
  { name: 'guests', type: 'number', required: true },
  { name: 'attendance', type: 'select', required: true },
  { name: 'notes', type: 'textarea', required: false },
  { name: 'event_id', type: 'hidden', required: false },
  { name: 'ticket_tier_id', type: 'select', required: true },
  { name: 'coupon_code', type: 'text', required: false },
]

test('success: basic user-data form can register silently', () => {
  assert.equal(eventRegistrationFormHasExtraFields(basicFields), false)
  assert.equal(
    decideEventRegistrationSilent({
      signedIn: true,
      hasExtraFields: false,
      hasName: true,
      hasEmail: true,
    }),
    true,
  )
  assert.equal(
    decideEventRegisterOpensForm({
      silent: true,
      hasTiers: true,
      tierChosen: false,
    }),
    false,
  )
})

test('success: an optional extra field still allows silent signup', () => {
  assert.equal(
    eventRegistrationFormHasExtraFields([
      ...basicFields,
      { name: 'callsign', type: 'text', required: false },
    ]),
    false,
  )
})

test('failure: extra required fields, terms, or a guest must see the form', () => {
  assert.equal(
    eventRegistrationFormHasExtraFields([
      ...basicFields,
      { name: 'callsign', type: 'text', required: true },
    ]),
    true,
  )
  assert.equal(
    eventRegistrationFormHasExtraFields([
      ...basicFields,
      { name: 'accept_terms', type: 'checkbox', required: true },
    ]),
    true,
  )
  assert.equal(
    decideEventRegistrationSilent({
      signedIn: false,
      hasExtraFields: false,
      hasName: false,
      hasEmail: false,
    }),
    false,
  )
  assert.equal(
    decideEventRegisterOpensForm({
      silent: false,
      hasTiers: true,
      tierChosen: true,
    }),
    true,
  )
  assert.equal(
    resolveEventRegistrationFormId({
      eventFormId: 'night-game-form',
      categoryFormId: 'category-form',
    }),
    'night-game-form',
  )
})
