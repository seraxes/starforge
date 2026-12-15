import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { withSelectedCountryOption } from './countries'
import type { ProfileEditorFieldState, ProfileEditorModel } from './form'
import type { VisibilityScope } from './fields'
import { profileEditorDraftFromModel } from './profile-editor-draft'

const here = path.dirname(fileURLToPath(import.meta.url))
const editorSource = readFileSync(path.join(here, 'components/ProfileEditor.tsx'), 'utf8')
const actionsSource = readFileSync(path.join(here, 'actions.ts'), 'utf8')

const frame = { x: 50, y: 50, zoom: 1 }

function field(
  visibility: VisibilityScope,
  configurable: boolean,
): ProfileEditorFieldState {
  return {
    enabled: true,
    required: false,
    label: 'Field',
    placeholder: '',
    description: '',
    visibility,
    configurable,
  }
}

function editorModel(
  values: Partial<ProfileEditorModel['values']> = {},
  fields: ProfileEditorModel['fields'] = {} as ProfileEditorModel['fields'],
): ProfileEditorModel {
  return {
    userId: 'u1',
    email: 'ada@example.com',
    values: {
      displayName: 'Ada',
      handle: 'ada',
      headline: '',
      bio: '',
      avatarMediaId: '',
      coverMediaId: '',
      avatarFrame: frame,
      coverFrame: frame,
      birthDate: '',
      gender: '',
      country: '',
      city: '',
      latitude: null,
      longitude: null,
      website: '',
      phone: '',
      links: [],
      locale: '',
      timezone: '',
      ...values,
    },
    fields,
    sections: [],
    scopes: ['public', 'registered', 'friends', 'private'],
    handleLockedUntil: null,
    locales: [],
    memberUploadsEnabled: true,
    heroExtensionValues: {},
  }
}

describe('profile editor saved fields', () => {
  it('keeps every saved field, including country and gender', () => {
    const draft = profileEditorDraftFromModel(
      editorModel({
        displayName: 'Ada Lovelace',
        handle: 'ada',
        headline: 'Mathematician',
        bio: 'Notes',
        birthDate: '1815-12-10',
        gender: 'female',
        country: 'HU',
        city: 'Budapest',
        website: 'https://ada.example',
        phone: '+36 1',
        locale: 'hu',
        timezone: 'Europe/Budapest',
        latitude: 47.5,
        longitude: 19.04,
        links: [{ label: 'Site', url: 'https://ada.example' }],
      }),
    )
    assert.equal(draft.country, 'HU')
    assert.equal(draft.gender, 'female')
    assert.equal(draft.city, 'Budapest')
    assert.equal(draft.displayName, 'Ada Lovelace')
    assert.equal(draft.headline, 'Mathematician')
    assert.equal(draft.bio, 'Notes')
    assert.equal(draft.birthDate, '1815-12-10')
    assert.equal(draft.website, 'https://ada.example')
    assert.equal(draft.phone, '+36 1')
    assert.equal(draft.locale, 'hu')
    assert.equal(draft.timezone, 'Europe/Budapest')
    assert.equal(draft.latitude, '47.5')
    assert.equal(draft.longitude, '19.04')
    assert.deepEqual(draft.links, [{ label: 'Site', url: 'https://ada.example' }])

    const refreshed = profileEditorDraftFromModel(
      editorModel({ country: 'DE', gender: 'male', city: 'Berlin' }),
    )
    assert.equal(refreshed.country, 'DE')
    assert.equal(refreshed.gender, 'male')
    assert.equal(refreshed.city, 'Berlin')
  })

  it('leaves a cleared country and gender empty', () => {
    const draft = profileEditorDraftFromModel(
      editorModel(
        { country: '', gender: '', city: 'Budapest', latitude: null, longitude: null },
        {
          country: field('public', true),
          displayName: field('public', false),
        } as ProfileEditorModel['fields'],
      ),
    )
    assert.equal(draft.country, '')
    assert.equal(draft.gender, '')
    assert.equal(draft.city, 'Budapest')
    assert.equal(draft.latitude, '')
    assert.equal(draft.longitude, '')
    assert.equal(draft.visibility.country, 'public')
    assert.equal(draft.visibility.displayName, undefined)
  })

  it('keeps the saved country selectable before the name list loads', () => {
    assert.deepEqual(withSelectedCountryOption([], 'HU'), [{ code: 'HU', name: 'HU' }])
    const named = [{ code: 'HU', name: 'Hungary' }, { code: 'DE', name: 'Germany' }]
    assert.equal(withSelectedCountryOption(named, 'HU'), named)
    assert.deepEqual(withSelectedCountryOption(named, ''), named)
    assert.deepEqual(withSelectedCountryOption([], '   '), [])
  })

  it('binds every saved control to the draft and repaints the account profile', () => {
    for (const key of [
      'displayName',
      'handle',
      'headline',
      'bio',
      'birthDate',
      'country',
      'city',
      'website',
      'phone',
      'locale',
      'timezone',
    ]) {
      assert.match(editorSource, new RegExp(`value=\\{draft\\.${key}\\}`))
      assert.match(editorSource, new RegExp(`onField\\('${key}'\\)`))
    }
    assert.match(editorSource, /value=\{genderValue\}/)
    assert.match(editorSource, /onField\('gender'\)/)
    assert.match(editorSource, /value=\{draft\.latitude\}/)
    assert.match(editorSource, /value=\{draft\.longitude\}/)
    assert.match(editorSource, /withSelectedCountryOption\(countries, draft\.country\)/)
    assert.doesNotMatch(editorSource, /defaultValue=/)

    const ownStart = actionsSource.indexOf('export async function saveOwnProfileAction')
    const adminStart = actionsSource.indexOf('export async function saveProfileAdminAction')
    const own = actionsSource.slice(ownStart, adminStart)
    assert.match(own, /revalidateSavedProfile\(userId, result\.profile\.handle, current\.handle\)/)
    const helperStart = actionsSource.indexOf('function revalidateSavedProfile')
    const helper = actionsSource.slice(helperStart, helperStart + 500)
    assert.match(helper, /revalidatePath\('\/account\/profile'\)/)
    assert.match(helper, /revalidatePath\(`\/u\/\$\{name\}`\)/)
  })
})
