import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  clearMemoryRateLimitBuckets,
  resetRateLimiterForTests,
} from '@/core/security/rate-limit'

import {
  buildEventDescriptionPrompt,
  decideEventAiDraftButtonVisible,
  decideEventDescriptionDraftInsert,
  descriptionHasVisibleText,
} from './ai-draft-rules'
import {
  checkEventsAiDraftRateLimit,
  EVENTS_AI_DRAFT_RATE_LIMIT_MAX,
} from './rate-limit'

const root = path.dirname(fileURLToPath(import.meta.url))

function readSrc(rel: string): string {
  return readFileSync(path.join(root, rel), 'utf8')
}

describe('events AI draft description', () => {
  it('success: draft inserts after confirm when text exists', () => {
    assert.equal(descriptionHasVisibleText('<p>Saved copy</p>'), true)
    assert.equal(
      decideEventDescriptionDraftInsert({
        currentHtml: '<p>Saved copy</p>',
        confirmed: false,
      }),
      'confirm',
    )
    assert.equal(
      decideEventDescriptionDraftInsert({
        currentHtml: '<p>Saved copy</p>',
        confirmed: true,
      }),
      'insert',
    )
    assert.equal(
      decideEventDescriptionDraftInsert({
        currentHtml: '',
        confirmed: false,
      }),
      'insert',
    )
    const draftUi = readSrc('event-description-draft.tsx')
    assert.match(draftUi, /decideEventDescriptionDraftInsert/)
    assert.match(draftUi, /window\.confirm/)
    assert.match(draftUi, /onInsert\(result\.text\)/)
    const fields = readSrc('event-basic-fields.tsx')
    assert.match(fields, /Draft description|EventDescriptionDraftControls/)
    const publicForm = readSrc('public/EventBasicForm.tsx')
    assert.match(publicForm, /aiDraftEnabled=\{aiDraftEnabled\}/)
    const adminFields = readSrc('admin/events-form-fields.tsx')
    assert.match(adminFields, /aiDraftEnabled=\{aiDraftEnabled\}/)
    assert.match(adminFields, /legend>Description/)
  })

  it('failure: button hidden when off or key missing', () => {
    assert.equal(
      decideEventAiDraftButtonVisible({
        aiDraftEnabled: false,
        providerReady: true,
      }),
      false,
    )
    assert.equal(
      decideEventAiDraftButtonVisible({
        aiDraftEnabled: true,
        providerReady: false,
      }),
      false,
    )
    assert.equal(
      decideEventAiDraftButtonVisible({
        aiDraftEnabled: true,
        providerReady: true,
      }),
      true,
    )
    const draftUi = readSrc('event-description-draft.tsx')
    assert.match(draftUi, /if \(!enabled\) return null/)
    const fields = readSrc('event-basic-fields.tsx')
    assert.match(fields, /aiDraftEnabled && draftAction/)
  })

  it('failure: rate limit refuses a burst', async () => {
    const savedRedis = process.env.REDIS_URL
    try {
      delete process.env.REDIS_URL
      clearMemoryRateLimitBuckets()
      resetRateLimiterForTests()
      const userId = `draft-burst-${Date.now()}`
      for (let i = 0; i < EVENTS_AI_DRAFT_RATE_LIMIT_MAX; i += 1) {
        const allowed = await checkEventsAiDraftRateLimit(userId)
        assert.equal(allowed.ok, true)
      }
      const blocked = await checkEventsAiDraftRateLimit(userId)
      assert.equal(blocked.ok, false)
    } finally {
      if (savedRedis === undefined) delete process.env.REDIS_URL
      else process.env.REDIS_URL = savedRedis
      clearMemoryRateLimitBuckets()
      resetRateLimiterForTests()
    }
  })

  it('prompt uses listing fields and skips a database dump', () => {
    const prompt = buildEventDescriptionPrompt({
      title: 'Night game',
      category: 'Skirmish',
      venueName: 'North field',
      venueAddress: '12 Range Road',
      startsAt: '2026-12-20T18:00',
      endsAt: '2026-12-20T22:00',
      capacity: '40',
      notes: 'Bring eye protection',
    })
    assert.match(prompt, /Title: Night game/)
    assert.match(prompt, /Category: Skirmish/)
    assert.match(prompt, /Venue: North field/)
    assert.match(prompt, /Address: 12 Range Road/)
    assert.match(prompt, /Notes: Bring eye protection/)
    assert.doesNotMatch(prompt, /@/)
    assert.doesNotMatch(prompt, /sf_events/)
    const helper = readSrc('ai-draft.ts')
    assert.match(helper, /getLlmProvider/)
    assert.doesNotMatch(helper, /openai|anthropic/i)
    const publicAction = readSrc('public-actions.ts')
    assert.match(publicAction, /draftPublicEventDescriptionAction/)
    const draftFn = publicAction.slice(
      publicAction.indexOf('export async function draftPublicEventDescriptionAction'),
    )
    assert.match(draftFn, /draftEventDescription/)
    assert.doesNotMatch(draftFn, /updateEventForViewer|createEventForViewer/)
    const adminAction = readSrc('actions.ts')
    const adminDraftFn = adminAction.slice(
      adminAction.indexOf('export async function draftAdminEventDescriptionAction'),
    )
    assert.match(adminDraftFn, /draftEventDescription/)
    assert.doesNotMatch(adminDraftFn, /updateEvent\(|createEvent\(/)
  })
})
