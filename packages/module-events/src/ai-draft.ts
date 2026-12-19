/**
 * Events helper — builds the prompt from listing fields and calls LlmProvider.
 * Never writes the event row. Never publishes.
 */

import 'server-only'

import { getLlmProvider, llmProviderReady } from '@/core/llm'
import { sanitizeRichHtml } from '@/modules/rich-editor/api.server'

import {
  EVENT_AI_DRAFT_FAILED_MESSAGE,
  EVENT_AI_DRAFT_MAX_TOKENS,
  EVENT_AI_DRAFT_SYSTEM,
  buildEventDescriptionPrompt,
  decideEventAiDraftButtonVisible,
  eventDescriptionDraftToHtml,
  normalizeEventDescriptionDraftInput,
  type EventDescriptionDraftInput,
  type EventDescriptionDraftResult,
} from './ai-draft-rules'
import { findEventCategoryById } from './categories'
import { loadEventsModuleSettings } from './settings'
import { findVenueById } from './store'

export {
  EVENT_AI_DRAFT_FAILED_MESSAGE,
  decideEventAiDraftButtonVisible,
} from './ai-draft-rules'

export async function eventsAiDraftAvailable(): Promise<boolean> {
  const loaded = await loadEventsModuleSettings()
  return decideEventAiDraftButtonVisible({
    aiDraftEnabled: loaded.settings.aiDraftEnabled === true,
    providerReady: llmProviderReady(),
  })
}

export async function draftEventDescription(
  raw: EventDescriptionDraftInput,
): Promise<EventDescriptionDraftResult> {
  if (!(await eventsAiDraftAvailable())) {
    return { error: EVENT_AI_DRAFT_FAILED_MESSAGE }
  }
  const input = normalizeEventDescriptionDraftInput(raw)
  if (!input.title) {
    return { error: 'Add a title before drafting a description.' }
  }

  const [category, venue] = await Promise.all([
    input.categoryId ? findEventCategoryById(input.categoryId) : Promise.resolve(null),
    input.venueId ? findVenueById(input.venueId) : Promise.resolve(null),
  ])

  const prompt = buildEventDescriptionPrompt({
    title: input.title,
    category: category?.title,
    venueName: venue?.name,
    venueAddress: venue?.address,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    capacity: input.capacity,
    notes: input.notes,
  })

  const provider = getLlmProvider()
  if (!provider) {
    return { error: EVENT_AI_DRAFT_FAILED_MESSAGE }
  }

  try {
    const result = await provider.complete({
      system: EVENT_AI_DRAFT_SYSTEM,
      prompt,
      maxTokens: EVENT_AI_DRAFT_MAX_TOKENS,
    })
    const html = sanitizeRichHtml(eventDescriptionDraftToHtml(result.text || ''))
    if (!html) return { error: EVENT_AI_DRAFT_FAILED_MESSAGE }
    return { ok: true, text: html }
  } catch (error) {
    console.error('[events:ai-draft]', error)
    return { error: EVENT_AI_DRAFT_FAILED_MESSAGE }
  }
}
