import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  WIZARD_LEAVE_FAILED_FALLBACK,
  createWizardState,
  goNext,
  hydrateWizardFromStepId,
  setWizardValues,
  settleWizardLeave,
  wizardLeaveErrorMessage,
} from './state'
import { pageWizardDraftHref } from './paths'
import {
  PAGE_WIZARD_DESCRIPTION_MAX,
  PAGE_WIZARD_INITIAL,
  PAGE_WIZARD_STEP_IDS,
  isPageWizardStepId,
  pageWizardCategorySchema,
  pageWizardContactSchema,
  pageWizardDescriptionSchema,
  pageWizardDraftWriteMode,
  pageWizardNameStepSchema,
  pageWizardPhotosSchema,
  type PageWizardValues,
} from './page-step-schemas'
import type { WizardStepDefinition } from './types'

const noop = () => null

function pageSteps(): WizardStepDefinition<PageWizardValues>[] {
  return [
    {
      id: 'category',
      title: 'Category',
      schema: pageWizardCategorySchema,
      component: noop,
      autoAdvance: true,
    },
    {
      id: 'name',
      title: 'Name',
      schema: pageWizardNameStepSchema,
      component: noop,
    },
    {
      id: 'contact',
      title: 'Contact',
      schema: pageWizardContactSchema,
      component: noop,
    },
    {
      id: 'photos',
      title: 'Photos',
      schema: pageWizardPhotosSchema,
      component: noop,
      optional: true,
    },
    {
      id: 'review',
      title: 'Review',
      schema: pageWizardPhotosSchema,
      component: noop,
    },
  ]
}

describe('page wizard steps (P1)', () => {
  it('registers five real step ids', () => {
    assert.deepEqual(PAGE_WIZARD_STEP_IDS, [
      'category',
      'name',
      'contact',
      'photos',
      'review',
    ])
    assert.equal(isPageWizardStepId('contact'), true)
    assert.equal(isPageWizardStepId('description'), false)
    assert.equal(isPageWizardStepId('pick'), false)
  })

  it('category auto-advances once and name is required', () => {
    const steps = pageSteps()
    const state = createWizardState(steps, PAGE_WIZARD_INITIAL)

    const refused = pageWizardCategorySchema.safeParse({ categoryId: 'arena' })
    assert.equal(refused.success, false)

    const picked = setWizardValues(steps, state, { categoryId: 'brand' })
    assert.equal(picked.state.currentIndex, 1)
    assert.equal(picked.leftStepId, 'category')
    assert.equal(picked.state.statuses.category, 'valid')

    const blocked = goNext(steps, picked.state)
    assert.equal(blocked.state.currentIndex, 1)
    assert.equal(blocked.state.statuses.name, 'invalid')
    assert.equal(blocked.leftStepId, null)
    const stayed = settleWizardLeave(picked.state, blocked, {
      ok: true,
      draftId: null,
    })
    assert.equal(stayed.replaceError, true)
    assert.equal(stayed.error, null)
    assert.equal(stayed.syncUrl, false)
    assert.equal(stayed.state.statuses.name, 'invalid')
    assert.equal(stayed.state.currentIndex, 1)

    const named = setWizardValues(steps, picked.state, { name: 'Night Ops' })
    const advanced = goNext(steps, named.state)
    assert.equal(advanced.state.currentIndex, 2)
    assert.equal(advanced.leftStepId, 'name')
  })

  it('successful name leave advances and keeps the draft id', () => {
    const steps = pageSteps()
    const state = createWizardState(steps, PAGE_WIZARD_INITIAL)
    const picked = setWizardValues(steps, state, { categoryId: 'brand' })
    const named = setWizardValues(steps, picked.state, { name: 'Night Ops' })
    const attempted = goNext(steps, named.state)
    assert.equal(attempted.leftStepId, 'name')

    const settled = settleWizardLeave(named.state, attempted, {
      ok: true,
      draftId: 'draft-1',
    })
    assert.equal(settled.error, null)
    assert.equal(settled.replaceError, true)
    assert.equal(settled.syncUrl, true)
    assert.equal(settled.draftId, 'draft-1')
    assert.equal(settled.state.currentIndex, 2)
    assert.equal(steps[settled.state.currentIndex]?.id, 'contact')
    assert.equal(
      pageWizardDraftHref('draft-1', steps[settled.state.currentIndex]?.id ?? ''),
      '/feed/pages/d/draft-1/contact',
    )
  })

  it('failed name leave stays on the name step and shows the server error', () => {
    const steps = pageSteps()
    const state = createWizardState(steps, PAGE_WIZARD_INITIAL)
    const picked = setWizardValues(steps, state, { categoryId: 'brand' })
    const named = setWizardValues(steps, picked.state, { name: 'Night Ops' })
    const attempted = goNext(steps, named.state)
    const messages = [
      'Verify your email before creating a page.',
      'You already have the maximum number of page drafts.',
      'Pages are turned off.',
      'Only staff can create pages.',
      'That page name is taken.',
    ]

    for (const message of messages) {
      const settled = settleWizardLeave(named.state, attempted, {
        ok: false,
        error: wizardLeaveErrorMessage(new Error(message)),
      })
      assert.equal(settled.syncUrl, false)
      assert.equal(settled.draftId, undefined)
      assert.equal(settled.replaceError, true)
      assert.equal(settled.error, message)
      assert.equal(settled.state.currentIndex, named.state.currentIndex)
      assert.equal(steps[settled.state.currentIndex]?.id, 'name')
      assert.equal(settled.state.values.name, 'Night Ops')
    }

    const blank = settleWizardLeave(named.state, attempted, {
      ok: false,
      error: wizardLeaveErrorMessage(new Error('   ')),
    })
    assert.equal(blank.error, WIZARD_LEAVE_FAILED_FALLBACK)
    assert.equal(wizardLeaveErrorMessage(null), WIZARD_LEAVE_FAILED_FALLBACK)
    assert.equal(blank.state.currentIndex, 1)

    const edited = setWizardValues(steps, named.state, { name: 'Night Ops West' })
    const kept = settleWizardLeave(named.state, edited, { ok: true, draftId: null })
    assert.equal(kept.replaceError, false)
    assert.equal(kept.syncUrl, false)
    assert.equal(kept.state.currentIndex, 1)
    assert.equal(kept.state.values.name, 'Night Ops West')
  })

  it('contact step requires a valid email and refuses bad optional fields', () => {
    const steps = pageSteps()
    const atContact = hydrateWizardFromStepId(steps, 'contact', {
      ...PAGE_WIZARD_INITIAL,
      categoryId: 'brand',
      name: 'Night Ops',
    })

    const missing = goNext(steps, atContact)
    assert.equal(missing.state.currentIndex, 2)
    assert.equal(missing.state.statuses.contact, 'invalid')
    assert.equal(missing.leftStepId, null)

    assert.equal(
      pageWizardContactSchema.safeParse({
        email: 'not-an-email',
        telephone: '',
        website: '',
        whatsapp: '',
        tiktok: '',
        instagram: '',
      }).success,
      false,
    )
    assert.equal(
      pageWizardContactSchema.safeParse({
        email: 'crew@nightops.test',
        telephone: 'call me',
        website: '',
        whatsapp: '',
        tiktok: '',
        instagram: '',
      }).success,
      false,
    )
    assert.equal(
      pageWizardContactSchema.safeParse({
        email: 'crew@nightops.test',
        telephone: '',
        website: 'ftp://example.com',
        whatsapp: '',
        tiktok: '',
        instagram: '',
      }).success,
      false,
    )
    assert.equal(
      pageWizardContactSchema.safeParse({
        email: 'crew@nightops.test',
        telephone: '',
        website: '',
        whatsapp: '',
        tiktok: 'nightops',
        instagram: '',
      }).success,
      false,
    )

    const filled = setWizardValues(steps, atContact, {
      email: 'crew@nightops.test',
      telephone: '+36 1 234 5678',
      website: 'https://nightops.test',
      whatsapp: 'https://wa.me/3612345678',
      tiktok: '@nightops',
      instagram: 'https://instagram.com/nightops',
    })
    const advanced = goNext(steps, filled.state)
    assert.equal(advanced.state.currentIndex, 3)
    assert.equal(advanced.leftStepId, 'contact')
    assert.equal(steps[advanced.state.currentIndex]?.id, 'photos')
  })

  it('a later frame patch keeps the photo id from the previous patch', () => {
    const steps = pageSteps()
    const atPhotos = hydrateWizardFromStepId(steps, 'photos', {
      ...PAGE_WIZARD_INITIAL,
      categoryId: 'brand',
      name: 'Night Ops',
      email: 'crew@nightops.test',
    })
    const picked = setWizardValues(steps, atPhotos, {
      avatarMediaId: 'avatar-1',
      coverMediaId: 'cover-1',
      avatarFrame: { x: 50, y: 50, zoom: 1 },
      coverFrame: { x: 50, y: 50, zoom: 1 },
    })
    const framed = setWizardValues(steps, picked.state, {
      avatarFrame: { x: 12, y: 40, zoom: 1.4 },
      coverFrame: { x: 20, y: 80, zoom: 1.5 },
    })
    assert.equal(framed.state.values.avatarMediaId, 'avatar-1')
    assert.equal(framed.state.values.coverMediaId, 'cover-1')
    assert.deepEqual(framed.state.values.avatarFrame, { x: 12, y: 40, zoom: 1.4 })
    assert.deepEqual(framed.state.values.coverFrame, { x: 20, y: 80, zoom: 1.5 })
  })

  it('description caps at 160 and photos stay skippable for publish', () => {
    const tooLong = 'x'.repeat(PAGE_WIZARD_DESCRIPTION_MAX + 1)
    assert.equal(
      pageWizardDescriptionSchema.safeParse({ description: tooLong }).success,
      false,
    )
    assert.equal(
      pageWizardNameStepSchema.safeParse({
        name: 'Night Ops',
        description: tooLong,
      }).success,
      false,
    )
    assert.equal(
      pageWizardDescriptionSchema.safeParse({ description: 'Short bio' }).success,
      true,
    )
    assert.equal(
      pageWizardPhotosSchema.safeParse({
        avatarMediaId: '',
        coverMediaId: '',
      }).success,
      true,
    )
  })

  it('name onLeave create vs update follows draft id', () => {
    assert.equal(pageWizardDraftWriteMode(null), 'create')
    assert.equal(pageWizardDraftWriteMode(''), 'create')
    assert.equal(pageWizardDraftWriteMode('  '), 'create')
    assert.equal(
      pageWizardDraftWriteMode('b2c3d4e5-f6a7-4890-b123-456789abcdef'),
      'update',
    )
  })

  it('refresh restores a draft step from the URL id', () => {
    const steps = pageSteps()
    const hydrated = hydrateWizardFromStepId(steps, 'photos', {
      ...PAGE_WIZARD_INITIAL,
      categoryId: 'venue',
      name: 'Arena North',
    })
    assert.equal(hydrated.currentIndex, 3)
    assert.equal(steps[hydrated.currentIndex]?.id, 'photos')
    assert.deepEqual(hydrated.statuses, {
      category: 'skipped',
      name: 'skipped',
      contact: 'skipped',
      photos: 'untouched',
      review: 'untouched',
    })
  })
})
