import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { z } from 'zod'

import {
  createWizardState,
  furthestValidIndex,
  goBack,
  goNext,
  goTo,
  hydrateWizardFromStepId,
  maxReachableIndex,
  setWizardValues,
  skipOptionalStep,
} from './state'
import {
  pageWizardDraftHref,
  pageWizardNewHref,
  parsePageWizardPath,
} from './paths'
import {
  clearWizardSession,
  overlayFilledWizardValues,
  readWizardSession,
  writeWizardSession,
  type WizardSessionStorage,
} from './persist'
import type { PageWizardValues } from './page-step-schemas'
import type { WizardStepDefinition } from './types'

type DummyValues = {
  pick: string
  label: string
  note: string
}

const noop = () => null

function dummySteps(): WizardStepDefinition<DummyValues>[] {
  return [
    {
      id: 'pick',
      title: 'Pick',
      schema: z.object({ pick: z.string().trim().min(1) }),
      component: noop,
      autoAdvance: true,
    },
    {
      id: 'label',
      title: 'Label',
      schema: z.object({ label: z.string().trim().min(1) }),
      component: noop,
    },
    {
      id: 'note',
      title: 'Note',
      schema: z.object({ note: z.string().max(160) }),
      component: noop,
      optional: true,
    },
    {
      id: 'review',
      title: 'Review',
      schema: z.object({}).passthrough(),
      component: noop,
    },
  ]
}

describe('social wizard engine (slice 4)', () => {
  it('back from step 1 stays put', () => {
    const steps = dummySteps()
    const state = createWizardState(steps)
    assert.equal(state.currentIndex, 0)
    const next = goBack(steps, state)
    assert.equal(next.currentIndex, 0)
    assert.equal(furthestValidIndex(steps, next.statuses), -1)
  })

  it('forward skips an unreachable step (clamps to furthestValid + 1)', () => {
    const steps = dummySteps()
    const state = createWizardState(steps)
    assert.equal(maxReachableIndex(state.statuses, steps), 0)

    const jumped = goTo(steps, state, 2)
    assert.equal(jumped.currentIndex, 0)

    const afterPick = setWizardValues(steps, state, { pick: 'alpha' })
    assert.equal(afterPick.state.currentIndex, 1)
    assert.equal(furthestValidIndex(steps, afterPick.state.statuses), 0)
    assert.equal(maxReachableIndex(afterPick.state.statuses, steps), 1)

    const stillBlocked = goTo(steps, afterPick.state, 3)
    assert.equal(stillBlocked.currentIndex, 1)
  })

  it('optional skip marks skipped', () => {
    const steps = dummySteps()
    let state = createWizardState(steps, {
      pick: 'alpha',
      label: 'Night Ops',
      note: '',
    })
    state = {
      ...state,
      currentIndex: 2,
      statuses: {
        pick: 'valid',
        label: 'valid',
        note: 'untouched',
        review: 'untouched',
      },
    }

    const refusedOnRequired = skipOptionalStep(steps, {
      ...state,
      currentIndex: 1,
    })
    assert.equal(refusedOnRequired.state.statuses.label, 'valid')
    assert.equal(refusedOnRequired.state.currentIndex, 1)

    const skipped = skipOptionalStep(steps, state)
    assert.equal(skipped.state.statuses.note, 'skipped')
    assert.equal(skipped.state.currentIndex, 3)
    assert.equal(skipped.leftStepId, 'note')
  })

  it('autoAdvance moves once', () => {
    const steps = dummySteps()
    const state = createWizardState(steps)
    const first = setWizardValues(steps, state, { pick: 'beta' })
    assert.equal(first.state.statuses.pick, 'valid')
    assert.equal(first.state.currentIndex, 1)
    assert.equal(first.leftStepId, 'pick')

    const second = setWizardValues(steps, first.state, { pick: 'gamma' })
    assert.equal(second.state.currentIndex, 1)
    assert.equal(second.leftStepId, null)
    assert.equal(second.state.values.pick, 'gamma')
  })

  it('refresh restores the step from the URL', () => {
    const steps = dummySteps()
    const hydrated = hydrateWizardFromStepId(steps, 'note')
    assert.equal(hydrated.currentIndex, 2)
    assert.deepEqual(hydrated.statuses, {
      pick: 'skipped',
      label: 'skipped',
      note: 'untouched',
      review: 'untouched',
    })
    assert.equal(steps[hydrated.currentIndex]?.id, 'note')

    const parsed = parsePageWizardPath('/feed/pages/new/note')
    assert.deepEqual(parsed, { kind: 'new', stepId: 'note' })
    const again = hydrateWizardFromStepId(
      steps,
      parsed.kind === 'new' ? parsed.stepId : null,
    )
    assert.equal(again.currentIndex, 2)

    const draftParsed = parsePageWizardPath(
      '/feed/pages/d/draft-1/label',
    )
    assert.deepEqual(draftParsed, {
      kind: 'draft',
      draftId: 'draft-1',
      stepId: 'label',
    })
    assert.equal(pageWizardNewHref('pick'), '/feed/pages/new/pick')
    assert.equal(
      pageWizardDraftHref('draft-1', 'review'),
      '/feed/pages/d/draft-1/review',
    )
  })

  it('Next validates before advancing and goTo is shared', () => {
    const steps = dummySteps()
    const state = createWizardState(steps)
    const blocked = goNext(steps, state)
    assert.equal(blocked.state.currentIndex, 0)
    assert.equal(blocked.state.statuses.pick, 'invalid')
    assert.equal(blocked.leftStepId, null)

    const ready = setWizardValues(steps, state, { pick: 'alpha' })
    // autoAdvance already moved; goNext from label without value stays
    const fromLabel = goNext(steps, ready.state)
    assert.equal(fromLabel.state.currentIndex, 1)
    assert.equal(fromLabel.state.statuses.label, 'invalid')

    const labeled = setWizardValues(steps, ready.state, { label: 'Ops' })
    assert.equal(labeled.state.currentIndex, 1)
    const advanced = goNext(steps, labeled.state)
    assert.equal(advanced.state.currentIndex, 2)
    assert.equal(advanced.state.statuses.label, 'valid')
  })

  it('restores a category that a step change would otherwise drop', () => {
    const base: Pick<
      PageWizardValues,
      'categoryId' | 'name' | 'description' | 'email' | 'avatarMediaId' | 'coverMediaId'
    > = {
      categoryId: '',
      name: '',
      description: '',
      email: '',
      avatarMediaId: '',
      coverMediaId: '',
    }
    const restored = overlayFilledWizardValues(base, {
      categoryId: 'community',
      email: 'crew@nightops.test',
    })
    assert.equal(restored.categoryId, 'community')
    assert.equal(restored.email, 'crew@nightops.test')
    assert.equal(restored.name, '')

    const storage = memoryStorage()
    writeWizardSession(storage, null, { categoryId: 'community', name: 'Night Ops' })
    assert.deepEqual(readWizardSession(storage, null), {
      categoryId: 'community',
      name: 'Night Ops',
    })
    writeWizardSession(storage, 'draft-1', { categoryId: 'team', name: 'Night Ops' })
    assert.equal(readWizardSession(storage, null), null)
    assert.equal(readWizardSession<Record<string, string>>(storage, 'draft-1')?.categoryId, 'team')
  })

  it('does not let an empty stored category wipe a saved one', () => {
    const base = {
      categoryId: 'brand',
      name: 'Ops',
      description: '',
      avatarMediaId: '',
      coverMediaId: '',
    }
    const kept = overlayFilledWizardValues(base, { categoryId: '   ', name: '' })
    assert.equal(kept.categoryId, 'brand')
    assert.equal(kept.name, 'Ops')

    const storage = memoryStorage()
    storage.setItem('sf-social-page-wizard:new', '{')
    assert.equal(readWizardSession(storage, null), null)
    writeWizardSession(storage, 'draft-9', { categoryId: 'venue' })
    clearWizardSession(storage, 'draft-9')
    assert.equal(readWizardSession(storage, 'draft-9'), null)
    assert.equal(readWizardSession(storage, null), null)
  })
})

function memoryStorage(): WizardSessionStorage {
  const map = new Map<string, string>()
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value)
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}
