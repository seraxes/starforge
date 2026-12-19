/**
 * Events AI draft — pure prompt, visibility, and insert rules.
 * No database dump. No PII beyond fields the editor already typed.
 */

export const EVENT_AI_DRAFT_SYSTEM =
  'You write a short event description for a public listing. Use only the facts given. Do not invent ticket prices, personal contact details, or unpublished logistics. Return plain paragraphs.'

export const EVENT_AI_DRAFT_MAX_TOKENS = 400
export const EVENT_AI_DRAFT_NOTES_MAX = 500
export const EVENT_AI_DRAFT_FAILED_MESSAGE = 'Could not draft a description. Try again.'
export const EVENT_AI_DRAFT_REPLACE_CONFIRM =
  'Replace the current description with this draft?'

export type EventDescriptionDraftFields = {
  title: string
  category?: string
  venueName?: string
  venueAddress?: string
  startsAt?: string
  endsAt?: string
  capacity?: string
  notes?: string
}

export type EventDescriptionDraftInput = {
  eventId?: string
  title: string
  categoryId: string
  venueId: string
  startsAt: string
  endsAt: string
  capacity: string
  notes: string
}

export type EventDescriptionDraftResult = {
  ok?: boolean
  text?: string
  error?: string
}

function clip(value: string | undefined, max: number): string {
  return (value || '').trim().slice(0, max)
}

function pushFact(lines: string[], label: string, value: string) {
  if (!value) return
  lines.push(`${label}: ${value}`)
}

/** Structured prompt from listing fields. Never dumps other tables. */
export function buildEventDescriptionPrompt(
  fields: EventDescriptionDraftFields,
): string {
  const lines: string[] = []
  pushFact(lines, 'Title', clip(fields.title, 200))
  pushFact(lines, 'Category', clip(fields.category, 200))
  pushFact(lines, 'Venue', clip(fields.venueName, 200))
  pushFact(lines, 'Address', clip(fields.venueAddress, 400))
  pushFact(lines, 'Starts', clip(fields.startsAt, 80))
  pushFact(lines, 'Ends', clip(fields.endsAt, 80))
  pushFact(lines, 'Capacity', clip(fields.capacity, 20))
  pushFact(lines, 'Notes', clip(fields.notes, EVENT_AI_DRAFT_NOTES_MAX))
  return lines.join('\n')
}

export function decideEventAiDraftButtonVisible(input: {
  aiDraftEnabled: boolean
  providerReady: boolean
}): boolean {
  return input.aiDraftEnabled === true && input.providerReady === true
}

export function descriptionHasVisibleText(html: string): boolean {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim().length > 0
}

/**
 * Draft lands in the editor only after confirm when text already exists.
 * Empty description inserts without confirm. Cancel keeps the current copy.
 */
export function decideEventDescriptionDraftInsert(input: {
  currentHtml: string
  confirmed: boolean
}): 'insert' | 'confirm' | 'keep' {
  if (!descriptionHasVisibleText(input.currentHtml)) return 'insert'
  return input.confirmed ? 'insert' : 'confirm'
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/** Plain model text → simple paragraphs for the description editor. */
export function eventDescriptionDraftToHtml(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  return trimmed
    .split(/\n{2,}/)
    .map((block) => escapeHtml(block).replace(/\n/g, '<br>'))
    .filter(Boolean)
    .map((block) => `<p>${block}</p>`)
    .join('')
}

export function normalizeEventDescriptionDraftInput(
  raw: EventDescriptionDraftInput,
): EventDescriptionDraftInput {
  return {
    eventId: clip(raw.eventId, 80) || undefined,
    title: clip(raw.title, 200),
    categoryId: clip(raw.categoryId, 80),
    venueId: clip(raw.venueId, 80),
    startsAt: clip(raw.startsAt, 80),
    endsAt: clip(raw.endsAt, 80),
    capacity: clip(raw.capacity, 20),
    notes: clip(raw.notes, EVENT_AI_DRAFT_NOTES_MAX),
  }
}
