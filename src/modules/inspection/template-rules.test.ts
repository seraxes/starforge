import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  listTemplatesForAdmin,
  listTemplatesForNewRuns,
  planDeleteTemplate,
  planInspectionWrite,
  validateItemFields,
  validateTemplateFields,
} from './template-rules'

describe('planInspectionWrite (pack off)', () => {
  it('refuses a write when the pack is off (failure path)', () => {
    const refused = planInspectionWrite(false)
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.equal(refused.reason, 'disabled')
    assert.equal(refused.wrote, false)
  })

  it('allows a write when the pack is on (success path)', () => {
    const ok = planInspectionWrite(true)
    assert.equal(ok.ok, true)
  })
})

describe('inspection template catalog', () => {
  it('accepts a new template with label, key, and subject kind (success path)', () => {
    const ok = validateTemplateFields(
      {
        label: 'Quality check',
        key: 'quality_check',
        subjectKind: 'asset',
      },
      undefined,
      ['other'],
    )
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.values.label, 'Quality check')
    assert.equal(ok.values.key, 'quality_check')
    assert.equal(ok.values.subjectKind, 'asset')
    assert.equal(ok.values.enabled, true)
  })

  it('refuses an empty template label (failure path)', () => {
    const refused = validateTemplateFields(
      { label: '   ', key: 'quality_check', subjectKind: 'asset' },
      undefined,
      [],
    )
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /label/i)
  })

  it('refuses an empty template key (failure path)', () => {
    const refused = validateTemplateFields(
      { label: 'Quality check', key: '   ', subjectKind: 'asset' },
      undefined,
      [],
    )
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /key/i)
  })

  it('refuses an empty subject kind (failure path)', () => {
    const refused = validateTemplateFields(
      { label: 'Quality check', key: 'quality_check', subjectKind: '  ' },
      undefined,
      [],
    )
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /subject kind/i)
  })

  it('refuses a duplicate template key (failure path)', () => {
    const refused = validateTemplateFields(
      { label: 'Another', key: 'quality_check', subjectKind: 'asset' },
      undefined,
      ['quality_check'],
    )
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /already in use/i)
  })
})

describe('inspection item fields', () => {
  it('accepts pass_fail, measure, text, and photo (success path)', () => {
    for (const response of ['pass_fail', 'measure', 'text', 'photo'] as const) {
      const ok = validateItemFields({
        templateId: 'itpl_1',
        label: 'Check',
        response,
        required: true,
        sortOrder: 1,
      })
      assert.equal(ok.ok, true)
      if (!ok.ok) return
      assert.equal(ok.values.response, response)
    }
  })

  it('refuses an empty item label (failure path)', () => {
    const refused = validateItemFields({
      templateId: 'itpl_1',
      label: '  ',
      response: 'pass_fail',
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /label/i)
  })

  it('refuses an unknown response (failure path)', () => {
    const refused = validateItemFields({
      templateId: 'itpl_1',
      label: 'Check',
      response: 'checkbox',
    })
    assert.equal(refused.ok, false)
    if (refused.ok) return
    assert.match(refused.error, /pass_fail, measure, text, or photo/i)
  })
})

describe('disabled templates stay on the admin list', () => {
  it('admin list keeps disabled rows; new-run list hides them', () => {
    const rows = [
      { id: 'a', enabled: true },
      { id: 'b', enabled: false },
    ]
    const admin = listTemplatesForAdmin(rows)
    assert.equal(admin.length, 2)
    assert.deepEqual(
      admin.map((row) => row.id),
      ['a', 'b'],
    )

    const forRuns = listTemplatesForNewRuns(rows)
    assert.equal(forRuns.length, 1)
    assert.equal(forRuns[0]?.id, 'a')
  })
})

describe('planDeleteTemplate', () => {
  it('refuses delete when the run count is above zero and keeps items (failure path)', () => {
    const blocked = planDeleteTemplate({ runCount: 2 })
    assert.equal(blocked.ok, false)
    if (blocked.ok) return
    assert.equal(blocked.kept, true)
    assert.equal(blocked.removeItems, false)
  })

  it('removes the template and its items together when the run count is zero (success path)', () => {
    const allowed = planDeleteTemplate({ runCount: 0 })
    assert.equal(allowed.ok, true)
    if (!allowed.ok) return
    assert.equal(allowed.removeTemplate, true)
    assert.equal(allowed.removeItems, true)
  })
})
