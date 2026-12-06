import React from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { ensureOnboardingEmailStartersSeeded } from '../email-starters'
import { ensureSeededEventTypes, listEventTypes } from '../event-type-store'
import { listWorkers } from '../procedure-store'
import { ensureSeededStatuses, listStatuses } from '../store'
import { ensureSeededTags, listTags } from '../tag-store'
import { OnboardingAdminNav } from './onboarding-admin-nav'
import { WorkersManager } from './workers-manager'

export const metadata = {
  title: 'People — Onboarding — Starforge',
  description: 'Onboarding workers table and invite (Onboarding module).',
}

/** product:onboarding — workers list + invite. */
export default async function OnboardingWorkersPage({
  searchParams,
}: {
  searchParams?: Promise<{
    statusId?: string
    eventKind?: string
    eventDay?: string
    todoTagId?: string
  }>
}) {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.onboarding)) {
    redirect('/admin/settings')
  }

  const params = (await searchParams) ?? {}
  const statusId = (params.statusId ?? '').trim()
  const eventKind = (params.eventKind ?? '').trim()
  const eventDay = (params.eventDay ?? '').trim()
  const todoTagId = (params.todoTagId ?? '').trim()

  const statuses = await ensureSeededStatuses().catch(async () => listStatuses())
  const eventTypes = await ensureSeededEventTypes().catch(async () => listEventTypes())
  const tags = await ensureSeededTags().catch(async () => listTags())
  await ensureOnboardingEmailStartersSeeded().catch(() => null)
  const workers = await listWorkers({
    statusId: statusId || undefined,
    eventKind: eventKind || undefined,
    eventDay: eventDay || undefined,
    todoTagId: todoTagId || undefined,
  })

  const todoTags = tags.filter((tag) => tag.todo)
  const eventTypeLabelByKind = new Map(
    eventTypes.map((type) => [type.key, type.label || type.key]),
  )

  return (
    <section className="admin-section admin-layouts-full">
      <OnboardingAdminNav active="people" />
      <h2>People</h2>
      <p className="lede admin-lede">
        Invite creates a Core user, places them in recruiting, and sends set-password plus
        application mail through Email Manager. Event outcomes stay on the card — they do not
        move the main status. Training reports:{' '}
        <Link href="/admin/onboarding/training">Training</Link>.
      </p>
      <WorkersManager
        workers={workers.map((row) => ({
          userId: row.userId,
          name: row.name,
          email: row.email,
          statusId: row.statusId,
          statusKey: row.statusKey,
          statusName: row.statusName,
          eventStack: row.eventStack.map((event) => ({
            kind: event.kind,
            eventDate: event.eventDate,
            label: eventTypeLabelByKind.get(event.kind) || event.kind,
          })),
          latestNoteBody: row.latestNoteBody,
          latestMailSubject: row.latestMailSubject,
        }))}
        statuses={statuses.map((s) => ({
          id: s.id,
          key: s.key,
          name: s.displayLabel || s.name,
        }))}
        eventTypes={eventTypes.map((type) => ({
          key: type.key,
          label: type.label || type.key,
        }))}
        todoTags={todoTags.map((tag) => ({
          id: tag.id,
          label: tag.label,
        }))}
        statusFilter={statusId}
        eventKindFilter={eventKind}
        eventDayFilter={eventDay}
        todoTagFilter={todoTagId}
      />
    </section>
  )
}
