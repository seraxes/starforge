import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  asBoolFlag,
  buildRequiredIconRows,
  collectRequiredIconSources,
  iconStatesForStatusKeys,
  mayApproveRequiredIcon,
  mayEnterStatusWaitingForIcons,
  normalizeRequiredFieldKeys,
  normalizeStepColor,
  requiredIconsProgress,
  resolveRequiredIconState,
} from './required-icons'

describe('onboarding required icons — value and mark', () => {
  it('empty value is not approved even with a mark', () => {
    assert.equal(
      resolveRequiredIconState({ value: '', hasApprovalMark: true }),
      'empty',
    )
    assert.equal(
      resolveRequiredIconState({ value: null, hasApprovalMark: true }),
      'empty',
    )
    assert.equal(
      resolveRequiredIconState({ value: undefined, hasApprovalMark: true }),
      'empty',
    )
    assert.equal(mayApproveRequiredIcon(''), false)
    assert.equal(mayApproveRequiredIcon(null), false)
    assert.equal(mayApproveRequiredIcon(undefined), false)
  })

  it('present value without a mark is submitted; with a mark is approved', () => {
    assert.equal(
      resolveRequiredIconState({ value: 'media_1', hasApprovalMark: false }),
      'submitted',
    )
    assert.equal(
      resolveRequiredIconState({ value: 'media_1', hasApprovalMark: true }),
      'approved',
    )
    assert.equal(mayApproveRequiredIcon('media_1'), true)
  })

  it('approving one listed key leaves the others unapproved', () => {
    const rows = buildRequiredIconRows({
      statuses: [
        {
          waitsForRequiredIcons: true,
          formDefinitionId: 'form_docs',
          requiredFieldKeys: ['licence', 'health', 'tax'],
        },
      ],
      payloadsByDefinitionId: {
        form_docs: {
          licence: 'file_a',
          health: 'file_b',
          tax: '123',
        },
      },
      approvedFieldKeys: ['licence'],
    })
    assert.equal(rows.length, 3)
    assert.equal(rows.find((row) => row.fieldKey === 'licence')?.state, 'approved')
    assert.equal(rows.find((row) => row.fieldKey === 'health')?.state, 'submitted')
    assert.equal(rows.find((row) => row.fieldKey === 'tax')?.state, 'submitted')

    const progress = requiredIconsProgress(rows.map((row) => row.state))
    assert.equal(progress.approved, 1)
    assert.equal(progress.total, 3)
  })
})

describe('onboarding required icons — move gate', () => {
  it('refuses a flagged status while any listed key is not approved', () => {
    const states = iconStatesForStatusKeys({
      requiredFieldKeys: ['licence', 'health'],
      formDefinitionId: 'form_docs',
      payload: { licence: 'a', health: 'b' },
      approvedFieldKeys: ['licence'],
    })
    assert.equal(
      mayEnterStatusWaitingForIcons({
        waitsForRequiredIcons: true,
        iconStates: states,
      }),
      false,
    )
  })

  it('allows a flagged status when every listed key is approved', () => {
    const states = iconStatesForStatusKeys({
      requiredFieldKeys: ['licence', 'health'],
      formDefinitionId: 'form_docs',
      payload: { licence: 'a', health: 'b' },
      approvedFieldKeys: ['licence', 'health'],
    })
    assert.equal(
      mayEnterStatusWaitingForIcons({
        waitsForRequiredIcons: true,
        iconStates: states,
      }),
      true,
    )
  })

  it('allows a non-flagged status while icons are still open', () => {
    const open = iconStatesForStatusKeys({
      requiredFieldKeys: ['licence'],
      formDefinitionId: 'form_docs',
      payload: { licence: 'a' },
      approvedFieldKeys: [],
    })
    assert.equal(open[0], 'submitted')
    assert.equal(
      mayEnterStatusWaitingForIcons({
        waitsForRequiredIcons: false,
        iconStates: open,
      }),
      true,
    )
  })

  it('refuses a flagged move when a listed key is empty even if marked', () => {
    const states = iconStatesForStatusKeys({
      requiredFieldKeys: ['licence'],
      formDefinitionId: 'form_docs',
      payload: { licence: '' },
      approvedFieldKeys: ['licence'],
    })
    assert.equal(states[0], 'empty')
    assert.equal(
      mayEnterStatusWaitingForIcons({
        waitsForRequiredIcons: true,
        iconStates: states,
      }),
      false,
    )
  })
})

describe('onboarding required icons — catalog helpers', () => {
  it('dedupes field keys across flagged statuses and ignores unflagged', () => {
    const sources = collectRequiredIconSources([
      {
        waitsForRequiredIcons: false,
        formDefinitionId: 'form_a',
        requiredFieldKeys: ['skip_me'],
      },
      {
        waitsForRequiredIcons: true,
        formDefinitionId: 'form_docs',
        requiredFieldKeys: ['licence', 'health'],
      },
      {
        waitsForRequiredIcons: true,
        formDefinitionId: 'form_other',
        requiredFieldKeys: ['licence', 'tax'],
      },
    ])
    assert.deepEqual(
      sources.map((row) => row.fieldKey),
      ['licence', 'health', 'tax'],
    )
    assert.equal(sources[0]?.formDefinitionId, 'form_docs')
    assert.equal(sources.find((row) => row.fieldKey === 'tax')?.formDefinitionId, 'form_other')
  })

  it('shows no icon row when no status waits for icons', () => {
    const rows = buildRequiredIconRows({
      statuses: [
        {
          waitsForRequiredIcons: false,
          formDefinitionId: 'form_docs',
          requiredFieldKeys: ['licence'],
        },
      ],
      payloadsByDefinitionId: { form_docs: { licence: 'x' } },
      approvedFieldKeys: [],
    })
    assert.deepEqual(rows, [])
    assert.deepEqual(requiredIconsProgress([]), { approved: 0, total: 0 })
  })

  it('normalizes field keys, step colour, and wait flag', () => {
    assert.deepEqual(normalizeRequiredFieldKeys('licence\nhealth, tax\nlicence'), [
      'licence',
      'health',
      'tax',
    ])
    assert.equal(normalizeStepColor('  #2563eb '), '#2563eb')
    assert.equal(normalizeStepColor(''), '')
    assert.equal(asBoolFlag(null, false), false)
    assert.equal(asBoolFlag('1', false), true)
    assert.equal(asBoolFlag(undefined, true), true)
  })
})
