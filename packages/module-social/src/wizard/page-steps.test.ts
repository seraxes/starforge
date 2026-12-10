import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  createWizardState,
  goNext,
  hydrateWizardFromStepId,
  setWizardValues,
} from './state'
import {
  PAGE_WIZARD_DESCRIPTION_MAX,
  PAGE_WIZARD_INITIAL,
  PAGE_WIZARD_STEP_IDS,
  isPageWizardStepId,
  pageWizardCategorySchema,
  pageWizardDescriptionSchema,
  pageWizardDraftWriteMode,
  pageWizardNameSchema,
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
      schema: pageWizardNameSchema,
      component: noop,
    },
    {
      id: 'description',
      title: 'Description',
      schema: pageWizardDescriptionSchema,
      component: noop,
      optional: true,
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

describe('page wizard steps (slice 5)', () => {
  it('registers five real step ids', () => {
    assert.deepEqual(PAGE_WIZARD_STEP_IDS, [
      'category',
      'name',
      'description',
      'photos',
      'review',
    ])
    assert.equal(isPageWizardStepId('photos'), true)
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
    assert.equal(picked.state.statuses[0], 'valid')

    const blocked = goNext(steps, picked.state)
    assert.equal(blocked.state.currentIndex, 1)
    assert.equal(blocked.state.statuses[1], 'invalid')

    const named = setWizardValues(steps, picked.state, { name: 'Night Ops' })
    const advanced = goNext(steps, named.state)
    assert.equal(advanced.state.currentIndex, 2)
    assert.equal(advanced.leftStepId, 'name')
  })

  it('description caps at 160 and photos stay skippable for publish', () => {
    const tooLong = 'x'.repeat(PAGE_WIZARD_DESCRIPTION_MAX + 1)
    assert.equal(
      pageWizardDescriptionSchema.safeParse({ description: tooLong }).success,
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
    assert.deepEqual(hydrated.statuses, [
      'skipped',
      'skipped',
      'skipped',
      'untouched',
      'untouched',
    ])
  })
})
