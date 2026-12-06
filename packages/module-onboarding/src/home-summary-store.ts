/**
 * Onboarding Company home data load. Maps counts via home-summary-rules.
 */

import 'server-only'

import { db } from '@/core/db'

import {
  sfOnboardingEvents,
  sfOnboardingFollowUps,
  sfOnboardingIdentityFacts,
} from '@/modules/onboarding/schema'
import { planOnboardingHomeSummary } from './home-summary-rules'
import { listStatuses } from './store'
import { listTags } from './tag-store'
import type { CompanyHomeRow } from '@/core/company-home/types'

function asStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw.map((item) => String(item ?? '').trim()).filter(Boolean)
}

/** Load bags and plan Company home rows for `now`. */
export async function loadOnboardingHomeSummaryRows(
  now: Date,
): Promise<CompanyHomeRow[]> {
  const [statuses, facts, tags, followUpRows, eventRows] = await Promise.all([
    listStatuses(),
    db
      .select({ statusId: sfOnboardingIdentityFacts.statusId })
      .from(sfOnboardingIdentityFacts),
    listTags(),
    db
      .select({ tags: sfOnboardingFollowUps.tags })
      .from(sfOnboardingFollowUps),
    db
      .select({
        eventDate: sfOnboardingEvents.eventDate,
        outcome: sfOnboardingEvents.outcome,
      })
      .from(sfOnboardingEvents),
  ])

  return planOnboardingHomeSummary(
    {
      statuses: statuses.map((status) => ({ id: status.id, phase: status.phase })),
      identityFacts: facts.map((row) => ({ statusId: (row.statusId ?? '').trim() })),
      tags: tags.map((tag) => ({ id: tag.id, todo: tag.todo })),
      followUps: followUpRows.map((row) => ({ tags: asStringList(row.tags) })),
      events: eventRows.map((row) => ({
        eventDate: (row.eventDate ?? '').trim(),
        outcome: (row.outcome ?? '').trim(),
      })),
    },
    now,
  )
}
