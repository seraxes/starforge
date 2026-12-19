import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  hydrateWizardFromStepId,
  reconcileWizardSteps,
  setWizardValues,
} from './state'
import {
  groupWizardDraftHref,
  groupWizardNewHref,
  parseGroupWizardPath,
} from './paths'
import {
  GROUP_WIZARD_INITIAL,
  GROUP_WIZARD_STEP_IDS,
  groupWizardCategorySchema,
  groupWizardNameStepSchema,
  groupWizardStepIdsForCategory,
  groupWizardVisibilitySchema,
  isGroupWizardStepId,
  type GroupWizardValues,
} from './group-step-schemas'
import type { WizardStepDefinition } from './types'

const noop = () => null

function groupSteps(): WizardStepDefinition<GroupWizardValues>[] {
  return [
    {
      id: 'category',
      title: 'Category',
      schema: groupWizardCategorySchema,
      component: noop,
      autoAdvance: true,
    },
    {
      id: 'name',
      title: 'Name',
      schema: groupWizardNameStepSchema,
      component: noop,
    },
    {
      id: 'cover',
      title: 'Cover',
      schema: groupWizardNameStepSchema,
      component: noop,
      optional: true,
    },
    {
      id: 'visibility',
      title: 'Visibility',
      schema: groupWizardVisibilitySchema,
      component: noop,
    },
    {
      id: 'review',
      title: 'Review',
      schema: groupWizardVisibilitySchema,
      component: noop,
    },
  ]
}

describe('group wizard steps (G1)', () => {
  it('registers the G1 step ids and builds them from the stored category', () => {
    assert.deepEqual(GROUP_WIZARD_STEP_IDS, [
      'category',
      'name',
      'cover',
      'visibility',
      'ranks',
      'review',
    ])
    assert.equal(isGroupWizardStepId('visibility'), true)
    assert.equal(isGroupWizardStepId('ranks'), true)
    assert.deepEqual(groupWizardStepIdsForCategory('general'), [
      'category',
      'name',
      'cover',
      'visibility',
      'review',
    ])
    assert.deepEqual(groupWizardStepIdsForCategory('team'), GROUP_WIZARD_STEP_IDS)
    assert.deepEqual(groupWizardStepIdsForCategory('association'), GROUP_WIZARD_STEP_IDS)
  })

  it('keys statuses by step id and can drop a later rank step', () => {
    const steps = groupSteps()
    const withRank: WizardStepDefinition<GroupWizardValues>[] = [
      ...steps.slice(0, 4),
      {
        id: 'ranks',
        title: 'Ranks',
        schema: groupWizardVisibilitySchema,
        component: noop,
      },
      steps[4]!,
    ]
    const hydrated = hydrateWizardFromStepId(withRank, 'visibility', {
      ...GROUP_WIZARD_INITIAL,
      categoryId: 'team-1',
      name: 'Alpha',
      visibility: 'closed',
    })
    assert.equal(hydrated.statuses.category, 'skipped')
    assert.equal(hydrated.statuses.ranks, 'untouched')

    const general = reconcileWizardSteps(withRank, steps, hydrated)
    assert.equal(general.statuses.ranks, undefined)
    assert.equal(general.statuses.visibility, 'untouched')
    assert.equal(steps[general.currentIndex]?.id, 'visibility')
  })

  it('uses group wizard routes and keeps join visibility on the schema', () => {
    assert.equal(groupWizardNewHref('category'), '/feed/groups/new/category')
    assert.equal(
      groupWizardDraftHref('draft-1', 'review'),
      '/feed/groups/d/draft-1/review',
    )
    assert.deepEqual(parseGroupWizardPath('/feed/groups/new/name'), {
      kind: 'new',
      stepId: 'name',
    })
    assert.deepEqual(parseGroupWizardPath('/feed/groups/d/draft-1/cover'), {
      kind: 'draft',
      draftId: 'draft-1',
      stepId: 'cover',
    })
    assert.equal(
      groupWizardVisibilitySchema.safeParse({ visibility: 'invite' }).success,
      true,
    )
    assert.equal(
      groupWizardVisibilitySchema.safeParse({ visibility: 'secret' }).success,
      false,
    )

    const steps = groupSteps()
    const state = hydrateWizardFromStepId(steps, 'category', GROUP_WIZARD_INITIAL)
    const picked = setWizardValues(steps, state, { categoryId: 'cat-1' })
    assert.equal(picked.state.statuses.category, 'valid')
    assert.equal(picked.state.currentIndex, 1)
  })
})
