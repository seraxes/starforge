import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  emptyTrainingChecklist,
  planQualificationOnChecklistPass,
  planQualificationOnQuizResult,
  shouldInsertTrainingPointsDefinition,
  statusIdAfterTrainingPass,
  trainingChecklistFromSubmissionPayload,
  trainingPointsPayloadFromSections,
  trainingReportChecklistForStorage,
  validateTrainerSlotFields,
  validateTrainerSlotIndex,
  validateTrainingChecklist,
  validateTrainingReportFields,
} from './training-rules'

describe('onboarding training checklist', () => {
  it('refuses a checklist that is not 14 sections', () => {
    const short = validateTrainingChecklist([{ key: 's01', level: 'shown', note: '' }])
    assert.equal(short.ok, false)
    if (short.ok) return
    assert.match(short.error, /14/)

    const empty = validateTrainingChecklist([])
    assert.equal(empty.ok, false)

    const fifteen = validateTrainingChecklist(
      Array.from({ length: 15 }, (_, i) => ({
        key: `s${String(i + 1).padStart(2, '0')}`,
        level: 'shown',
        note: '',
      })),
    )
    assert.equal(fifteen.ok, false)
  })

  it('accepts exactly 14 sections', () => {
    const ok = validateTrainingChecklist(emptyTrainingChecklist())
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.sections.length, 14)
  })

  it('puts a saved point in the Forms payload by section key and level', () => {
    const sections = emptyTrainingChecklist()
    sections[0] = { ...sections[0]!, level: 'shown', note: 'walk done' }
    sections[2] = { ...sections[2]!, level: 'independent', note: '' }
    const payload = trainingPointsPayloadFromSections(sections)
    assert.equal(payload.s01, 'shown')
    assert.equal(payload.s01_note, 'walk done')
    assert.equal(payload.s03, 'independent')
    assert.equal(payload.s03_note, '')
    assert.equal(Object.keys(payload).includes('label'), false)
    assert.ok(!JSON.stringify(payload).includes('Vehicle walkaround'))
  })

  it('keeps point text off the report checklist column', () => {
    const stored = trainingReportChecklistForStorage()
    assert.deepEqual(stored, [])
    assert.equal(JSON.stringify(stored).includes('shown'), false)
    assert.equal(JSON.stringify(stored).includes('Vehicle'), false)
    assert.equal(JSON.stringify(stored).includes('note'), false)
  })

  it('renders no points when the Forms submission is missing', () => {
    assert.equal(trainingChecklistFromSubmissionPayload(null), null)
    assert.equal(trainingChecklistFromSubmissionPayload(undefined), null)
  })

  it('refuses an invalid level on a 14-section checklist', () => {
    const sections = emptyTrainingChecklist().map((row) => ({ ...row }))
    const bad = validateTrainingChecklist(
      sections.map((row, i) =>
        i === 0 ? { key: row.key, label: row.label, level: 'mastered', note: '' } : row,
      ),
    )
    assert.equal(bad.ok, false)
    if (bad.ok) return
    assert.match(bad.error, /shown, practiced, or independent/)
  })

  it('does not re-insert the training-points definition when one already exists', () => {
    assert.equal(shouldInsertTrainingPointsDefinition(null), true)
    assert.equal(shouldInsertTrainingPointsDefinition(''), true)
    assert.equal(shouldInsertTrainingPointsDefinition('onboarding-training-points'), false)
  })
})

describe('onboarding training qualification', () => {
  it('creates a qualification on checklist pass and leaves status unchanged', () => {
    const before = 'status_recruiting'
    const plan = planQualificationOnChecklistPass({
      statusId: before,
      passed: 'yes',
      reportDate: '2026-11-27',
      hasQualificationForSource: false,
    })
    assert.equal(plan.createQualification, true)
    assert.equal(plan.source, 'checklist')
    assert.equal(plan.qualifiedDate, '2026-11-27')
    assert.equal(plan.statusId, before)
    assert.equal(statusIdAfterTrainingPass(before), before)

    const second = planQualificationOnChecklistPass({
      statusId: before,
      passed: 'yes',
      reportDate: '2026-11-28',
      hasQualificationForSource: true,
    })
    assert.equal(second.createQualification, false)
    assert.equal(second.statusId, before)
  })

  it('does not create a qualification on quiz fail', () => {
    const before = 'status_recruiting'
    const plan = planQualificationOnQuizResult({
      statusId: before,
      passed: false,
      hasQualificationForSource: false,
    })
    assert.equal(plan.createQualification, false)
    assert.equal(plan.source, 'quiz')
    assert.equal(plan.statusId, before)
  })

  it('creates a qualification on quiz pass once', () => {
    const before = 'status_active'
    const plan = planQualificationOnQuizResult({
      statusId: before,
      passed: true,
      qualifiedDate: '2026-11-27',
      hasQualificationForSource: false,
    })
    assert.equal(plan.createQualification, true)
    assert.equal(plan.statusId, before)
  })
})

describe('onboarding trainer slot instructor gate', () => {
  it('refuses a slot when instructorIsTrainer is false', () => {
    const bad = validateTrainerSlotFields(
      {
        instructorUserId: 'user_not_trainer',
        slotDate: '2026-12-15',
        slotIndex: 1,
      },
      undefined,
      { instructorIsTrainer: false },
    )
    assert.equal(bad.ok, false)
    if (bad.ok) return
    assert.match(bad.error, /trainer/i)
  })

  it('accepts a slot for a flagged trainer and keeps eventId', () => {
    const ok = validateTrainerSlotFields(
      {
        instructorUserId: 'user_trainer',
        slotDate: '2026-12-15',
        slotIndex: 2,
        eventId: 'onb_event_1',
        traineeUserId: 'user_trainee',
      },
      undefined,
      { instructorIsTrainer: true },
    )
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.values.eventId, 'onb_event_1')
    assert.equal(ok.values.slotIndex, 2)
  })
})

describe('onboarding trainer slot index', () => {
  it('refuses a trainer slot index above 3', () => {
    const four = validateTrainerSlotIndex(4)
    assert.equal(four.ok, false)
    if (four.ok) return
    assert.match(four.error, /1 and 3|between 1/i)

    const five = validateTrainerSlotIndex('5')
    assert.equal(five.ok, false)

    const zero = validateTrainerSlotIndex(0)
    assert.equal(zero.ok, false)
  })

  it('accepts slot indexes 1–3', () => {
    for (const n of [1, 2, 3]) {
      const ok = validateTrainerSlotIndex(n)
      assert.equal(ok.ok, true)
      if (!ok.ok) return
      assert.equal(ok.slotIndex, n)
    }
  })
})

describe('onboarding training report fields', () => {
  it('requires trainee and a 14-section checklist', () => {
    const bad = validateTrainingReportFields({
      traineeUserId: '',
      checklist: emptyTrainingChecklist(),
    })
    assert.equal(bad.ok, false)

    const ok = validateTrainingReportFields({
      traineeUserId: 'user_trainee',
      instructorUserId: 'user_instructor',
      reportDate: '2026-11-27',
      status: 'open',
      passed: 'yes',
      checklist: emptyTrainingChecklist(),
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.values.passed, 'yes')
    assert.equal(ok.values.checklist.length, 14)
  })
})
