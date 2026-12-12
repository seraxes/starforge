import React from 'react'
import { redirect } from 'next/navigation'

import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'

import { listWorkers } from '../procedure-store'
import { ensureOnboardingTrainingPointsFormSeeded } from '../training-form'
import {
  listInstructorPeople,
  listQualifications,
  listTrainerSlots,
  listTrainingReports,
  loadTrainingPointsForReport,
} from '../training-store'
import { OnboardingAdminNav } from './onboarding-admin-nav'
import { TrainingManager } from './training-manager'

export const metadata = {
  title: 'Training — Onboarding — Starforge',
  description: 'Training reports and trainer calendar (Onboarding module).',
}

/** product:onboarding — training reports (default) or trainer calendar (?view=calendar). */
export default async function OnboardingTrainingPage({
  searchParams,
}: {
  searchParams?: Promise<{ view?: string }>
}) {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.onboarding)) {
    redirect('/admin/settings')
  }

  const params = (await searchParams) ?? {}
  const view = params.view === 'calendar' ? 'calendar' : 'reports'

  await ensureOnboardingTrainingPointsFormSeeded()

  const [reports, slots, instructors, qualifications, workers] = await Promise.all([
    listTrainingReports(),
    listTrainerSlots(),
    listInstructorPeople(),
    listQualifications(),
    listWorkers(),
  ])

  const reportPoints = await Promise.all(
    reports.map(async (r) => ({
      id: r.id,
      points: await loadTrainingPointsForReport(r),
    })),
  )
  const pointsByReportId = new Map(reportPoints.map((row) => [row.id, row.points]))

  const people = workers.map((w) => ({
    userId: w.userId,
    label: w.name || w.email || w.userId,
    statusId: w.statusId,
    statusName: w.statusName || w.statusKey || '',
  }))

  return (
    <section className="admin-section admin-layouts-full">
      <OnboardingAdminNav active="training" />
      <h2>Training</h2>
      <p className="lede admin-lede">
        {view === 'calendar'
          ? 'Trainer calendar for our instructor drivers (identity trainer flag). Max 3 slots per instructor per day. Internal person-card events sync slots here.'
          : 'Practical training reports and qualifications. Points live in Forms; a pass records a qualification date without moving status. Cross-link to the trainer calendar for assignments.'}
      </p>
      <TrainingManager
        view={view}
        people={people}
        instructors={instructors.map((i) => ({
          userId: i.userId,
          label: i.label,
          phone: i.phone,
        }))}
        reports={reports.map((r) => ({
          id: r.id,
          traineeUserId: r.traineeUserId,
          instructorUserId: r.instructorUserId,
          reportDate: r.reportDate,
          depotKey: r.depotKey,
          depotLabel: r.depotLabel,
          trainingDay: r.trainingDay,
          plate: r.plate,
          rounds: r.rounds,
          drove: r.drove,
          status: r.status,
          passed: r.passed,
          note: r.note,
          checklist: pointsByReportId.get(r.id) ?? [],
          submissionId: r.submissionId,
          mediaId: r.mediaId,
        }))}
        slots={slots.map((s) => ({
          id: s.id,
          instructorUserId: s.instructorUserId,
          slotDate: s.slotDate,
          slotIndex: s.slotIndex,
          startTime: s.startTime,
          locationCode: s.locationCode,
          traineeUserId: s.traineeUserId,
          kind: s.kind,
          status: s.status,
          eventId: s.eventId,
        }))}
        qualifications={qualifications.map((q) => ({
          id: q.id,
          userId: q.userId,
          source: q.source,
          qualifiedDate: q.qualifiedDate,
          createdAt: q.createdAt.toISOString(),
        }))}
      />
    </section>
  )
}
