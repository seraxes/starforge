import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { normalizeMediaIds, planFinishRun, planStartRun } from './run-rules'
import type { FinishItemLookup } from './run-rules'

const enabledTemplate = {
  key: 'quality_check',
  subjectKind: 'asset',
  enabled: true,
}

const requiredPassFail: FinishItemLookup = {
  id: 'iitem_1',
  label: 'Visual',
  response: 'pass_fail',
  required: true,
}

const requiredMeasure: FinishItemLookup = {
  id: 'iitem_2',
  label: 'Reading',
  response: 'measure',
  required: true,
}

describe('planStartRun', () => {
  it('starts a run and copies the subject label snapshot (success path)', () => {
    const ok = planStartRun({
      packEnabled: true,
      rateLimitOk: true,
      template: enabledTemplate,
      subjectId: 'subj_1',
      subjectLabel: 'Unit A',
      inspectorUserId: 'user_1',
      hasOpenRun: false,
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.run.templateKey, 'quality_check')
    assert.equal(ok.run.subjectKind, 'asset')
    assert.equal(ok.run.subjectId, 'subj_1')
    assert.equal(ok.run.subjectLabel, 'Unit A')
    assert.equal(ok.run.inspectorUserId, 'user_1')
    assert.equal(ok.run.result, 'incomplete')
  })

  it('refuses a second open run of the same template and subject (failure path)', () => {
    const refused = planStartRun({
      packEnabled: true,
      rateLimitOk: true,
      template: enabledTemplate,
      subjectId: 'subj_1',
      subjectLabel: 'Unit A',
      inspectorUserId: 'user_1',
      hasOpenRun: true,
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.equal(refused.wrote, false)
    assert.match(refused.error, /open run/i)
  })

  it('refuses a disabled template (failure path)', () => {
    const refused = planStartRun({
      packEnabled: true,
      rateLimitOk: true,
      template: { ...enabledTemplate, enabled: false },
      subjectId: 'subj_1',
      subjectLabel: 'Unit A',
      inspectorUserId: 'user_1',
      hasOpenRun: false,
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.equal(refused.wrote, false)
    assert.match(refused.error, /disabled/i)
  })

  it('refuses a missing template (failure path)', () => {
    const refused = planStartRun({
      packEnabled: true,
      rateLimitOk: true,
      template: null,
      subjectId: 'subj_1',
      subjectLabel: 'Unit A',
      inspectorUserId: 'user_1',
      hasOpenRun: false,
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.equal(refused.wrote, false)
    assert.match(refused.error, /not found/i)
  })

  it('refuses an empty subject id or label (failure path)', () => {
    const emptyId = planStartRun({
      packEnabled: true,
      rateLimitOk: true,
      template: enabledTemplate,
      subjectId: '  ',
      subjectLabel: 'Unit A',
      inspectorUserId: 'user_1',
      hasOpenRun: false,
    })
    assert.equal(emptyId.ok, false)
    if (!emptyId.ok) assert.equal(emptyId.wrote, false)

    const emptyLabel = planStartRun({
      packEnabled: true,
      rateLimitOk: true,
      template: enabledTemplate,
      subjectId: 'subj_1',
      subjectLabel: '   ',
      inspectorUserId: 'user_1',
      hasOpenRun: false,
    })
    assert.equal(emptyLabel.ok, false)
    if (!emptyLabel.ok) {
      assert.equal(emptyLabel.wrote, false)
      assert.match(emptyLabel.error, /label/i)
    }
  })

  it('writes nothing when the pack is off (failure path)', () => {
    const refused = planStartRun({
      packEnabled: false,
      rateLimitOk: true,
      template: enabledTemplate,
      subjectId: 'subj_1',
      subjectLabel: 'Unit A',
      inspectorUserId: 'user_1',
      hasOpenRun: false,
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.equal(refused.wrote, false)
    assert.equal(refused.reason, 'disabled')
  })

  it('writes nothing when the rate limit is refused (failure path)', () => {
    const refused = planStartRun({
      packEnabled: true,
      rateLimitOk: false,
      template: enabledTemplate,
      subjectId: 'subj_1',
      subjectLabel: 'Unit A',
      inspectorUserId: 'user_1',
      hasOpenRun: false,
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.equal(refused.wrote, false)
    assert.equal(refused.reason, 'rate_limited')
  })

  it('allows a new run after a finished one (success path)', () => {
    const ok = planStartRun({
      packEnabled: true,
      rateLimitOk: true,
      template: enabledTemplate,
      subjectId: 'subj_1',
      subjectLabel: 'Unit A',
      inspectorUserId: 'user_1',
      hasOpenRun: false,
    })
    assert.equal(ok.ok, true)
  })
})

describe('planFinishRun', () => {
  it('finishes with required values and sets pass (success path)', () => {
    const ok = planFinishRun({
      packEnabled: true,
      rateLimitOk: true,
      run: { id: 'irun_1', result: 'incomplete' },
      items: [requiredPassFail, requiredMeasure],
      results: [
        { itemId: 'iitem_1', value: 'pass' },
        { itemId: 'iitem_2', value: ' 12.5 ' },
      ],
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.plan.result, 'pass')
    assert.equal(ok.plan.itemResults.length, 2)
    assert.equal(ok.plan.itemResults[0]?.value, 'pass')
    assert.equal(ok.plan.itemResults[1]?.value, '12.5')
  })

  it('sets fail when a pass_fail item is fail and stores a ticket id without opening one (success path)', () => {
    const ok = planFinishRun({
      packEnabled: true,
      rateLimitOk: true,
      run: { id: 'irun_1', result: 'incomplete' },
      items: [requiredPassFail],
      results: [{ itemId: 'iitem_1', value: 'fail', ticketId: 'tkt_99' }],
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.plan.result, 'fail')
    assert.equal(ok.plan.itemResults[0]?.ticketId, 'tkt_99')
    // Plan only stores text — no Support / Fleet / Resources call fields.
    assert.equal('openTicket' in ok.plan, false)
    assert.equal('writeOtherPack' in ok.plan, false)
  })

  it('refuses finish while a required item has no value (failure path)', () => {
    const refused = planFinishRun({
      packEnabled: true,
      rateLimitOk: true,
      run: { id: 'irun_1', result: 'incomplete' },
      items: [requiredPassFail, requiredMeasure],
      results: [{ itemId: 'iitem_1', value: 'pass' }],
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.equal(refused.wrote, false)
    assert.match(refused.error, /required/i)
  })

  it('accepts pass, fail, or na on pass_fail (success path)', () => {
    for (const value of ['pass', 'fail', 'na'] as const) {
      const ok = planFinishRun({
        packEnabled: true,
        rateLimitOk: true,
        run: { id: 'irun_1', result: 'incomplete' },
        items: [requiredPassFail],
        results: [{ itemId: 'iitem_1', value }],
      })
      assert.equal(ok.ok, true)
      if (!ok.ok) return
      assert.equal(ok.plan.itemResults[0]?.value, value)
      assert.equal(ok.plan.result, value === 'fail' ? 'fail' : 'pass')
    }
  })

  it('stores photo Media ids the caller already has (success path)', () => {
    const ok = planFinishRun({
      packEnabled: true,
      rateLimitOk: true,
      run: { id: 'irun_1', result: 'incomplete' },
      items: [
        {
          id: 'iitem_photo',
          label: 'Photo',
          response: 'photo',
          required: true,
        },
      ],
      results: [{ itemId: 'iitem_photo', mediaIds: ['med_1', 'med_2'] }],
    })
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.deepEqual(ok.plan.itemResults[0]?.mediaIds, ['med_1', 'med_2'])
    assert.equal(ok.plan.result, 'pass')
  })

  it('writes nothing when the pack is off (failure path)', () => {
    const refused = planFinishRun({
      packEnabled: false,
      rateLimitOk: true,
      run: { id: 'irun_1', result: 'incomplete' },
      items: [requiredPassFail],
      results: [{ itemId: 'iitem_1', value: 'pass' }],
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.equal(refused.wrote, false)
    assert.equal(refused.reason, 'disabled')
  })

  it('writes nothing when the rate limit is refused (failure path)', () => {
    const refused = planFinishRun({
      packEnabled: true,
      rateLimitOk: false,
      run: { id: 'irun_1', result: 'incomplete' },
      items: [requiredPassFail],
      results: [{ itemId: 'iitem_1', value: 'pass' }],
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.equal(refused.wrote, false)
    assert.equal(refused.reason, 'rate_limited')
  })
})

describe('normalizeMediaIds', () => {
  it('trims and dedupes Media ids', () => {
    assert.deepEqual(normalizeMediaIds([' med_1 ', 'med_1', 'med_2']), [
      'med_1',
      'med_2',
    ])
    assert.deepEqual(normalizeMediaIds('med_a, med_b'), ['med_a', 'med_b'])
  })
})
