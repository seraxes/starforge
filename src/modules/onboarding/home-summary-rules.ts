/**
 * Pure Onboarding Company home row planning.
 * Unit tests inject `now` — no clock, no database.
 */

import { isEventOutcomeOpen } from './event-type-settings-rules'
import type { CompanyHomeRow } from '@/core/company-home/types'

function asTrimmed(raw: unknown): string {
  return String(raw ?? '').trim()
}

function parseDateOnly(raw: string): Date | null {
  const value = asTrimmed(raw)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const d = new Date(`${value}T00:00:00.000Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** True when the calendar day overlaps [now, now + 48 hours). */
export function eventDateInNext48Hours(eventDate: string, now: Date): boolean {
  const day = parseDateOnly(eventDate)
  if (!day) return false
  const windowEnd = new Date(now.getTime() + 48 * 60 * 60 * 1000)
  const dayEnd = new Date(day.getTime() + 24 * 60 * 60 * 1000)
  return day.getTime() < windowEnd.getTime() && dayEnd.getTime() > now.getTime()
}

export type OnboardingHomeSummaryInput = {
  statuses: ReadonlyArray<{ id: string; phase: string }>
  /** People whose main step is statusId. */
  identityFacts: ReadonlyArray<{ statusId: string }>
  tags: ReadonlyArray<{ id: string; todo: boolean }>
  followUps: ReadonlyArray<{ tags: readonly string[] }>
  events: ReadonlyArray<{ eventDate: string; outcome: string }>
}

/**
 * New applicants (main step phase recruiting), open to-dos (follow-up with a
 * to-do tag), events in the next 48 hours (open outcome).
 */
export function planOnboardingHomeSummary(
  input: OnboardingHomeSummaryInput,
  now: Date,
): CompanyHomeRow[] {
  const recruitingIds = new Set(
    input.statuses
      .filter((status) => asTrimmed(status.phase) === 'recruiting')
      .map((status) => asTrimmed(status.id))
      .filter(Boolean),
  )
  let newApplicants = 0
  for (const fact of input.identityFacts) {
    if (recruitingIds.has(asTrimmed(fact.statusId))) newApplicants += 1
  }

  const todoTagIds = new Set(
    input.tags
      .filter((tag) => tag.todo === true)
      .map((tag) => asTrimmed(tag.id))
      .filter(Boolean),
  )
  let openTodos = 0
  for (const followUp of input.followUps) {
    const tags = Array.isArray(followUp.tags) ? followUp.tags : []
    if (tags.some((id) => todoTagIds.has(asTrimmed(id)))) openTodos += 1
  }

  let eventsSoon = 0
  for (const event of input.events) {
    if (!isEventOutcomeOpen(asTrimmed(event.outcome))) continue
    if (!eventDateInNext48Hours(event.eventDate, now)) continue
    eventsSoon += 1
  }

  return [
    {
      key: 'onboarding.new_applicants',
      label: 'New applicants',
      count: newApplicants,
      href: '/admin/onboarding',
      tone: 'default',
    },
    {
      key: 'onboarding.open_todos',
      label: 'Open to-dos',
      count: openTodos,
      href: '/admin/onboarding',
      tone: 'default',
    },
    {
      key: 'onboarding.events_48h',
      label: 'Events in 48 hours',
      count: eventsSoon,
      href: '/admin/onboarding',
      tone: 'default',
    },
  ]
}
