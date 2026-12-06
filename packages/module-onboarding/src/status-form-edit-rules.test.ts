import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  mayEditStatusForm,
  normalizeFormEditorAudience,
  validateFormEditorAudience,
} from './status-form-edit-rules'

describe('onboarding who may edit — normalize / validate', () => {
  it('defaults blank to both', () => {
    assert.equal(normalizeFormEditorAudience(''), 'both')
    assert.equal(normalizeFormEditorAudience(null), 'both')
    assert.equal(normalizeFormEditorAudience(undefined), 'both')
    assert.equal(normalizeFormEditorAudience('  '), 'both')

    const ok = validateFormEditorAudience('')
    assert.equal(ok.ok, true)
    if (!ok.ok) return
    assert.equal(ok.value, 'both')
  })

  it('accepts driver, manager, and both', () => {
    for (const value of ['driver', 'manager', 'both'] as const) {
      const ok = validateFormEditorAudience(value)
      assert.equal(ok.ok, true)
      if (!ok.ok) return
      assert.equal(ok.value, value)
    }
  })

  it('refuses an unknown audience on save', () => {
    const bad = validateFormEditorAudience('staff')
    assert.equal(bad.ok, false)
    if (bad.ok) return
    assert.match(bad.error, /who may edit/i)
  })
})

describe('onboarding who may edit — mayEditStatusForm', () => {
  const subject = 'user_driver'
  const manager = 'user_manager'

  it('allows the subject on driver and both', () => {
    assert.equal(
      mayEditStatusForm({
        audience: 'driver',
        viewerUserId: subject,
        subjectUserId: subject,
      }),
      true,
    )
    assert.equal(
      mayEditStatusForm({
        audience: 'both',
        viewerUserId: subject,
        subjectUserId: subject,
      }),
      true,
    )
  })

  it('refuses the subject on a manager-only form', () => {
    assert.equal(
      mayEditStatusForm({
        audience: 'manager',
        viewerUserId: subject,
        subjectUserId: subject,
      }),
      false,
    )
  })

  it('allows a manager on manager and both', () => {
    assert.equal(
      mayEditStatusForm({
        audience: 'manager',
        viewerUserId: manager,
        subjectUserId: subject,
      }),
      true,
    )
    assert.equal(
      mayEditStatusForm({
        audience: 'both',
        viewerUserId: manager,
        subjectUserId: subject,
      }),
      true,
    )
  })

  it('refuses a manager on a driver-only form', () => {
    assert.equal(
      mayEditStatusForm({
        audience: 'driver',
        viewerUserId: manager,
        subjectUserId: subject,
      }),
      false,
    )
  })

  it('refuses an unknown audience unless bypass applies', () => {
    assert.equal(
      mayEditStatusForm({
        audience: 'staff',
        viewerUserId: subject,
        subjectUserId: subject,
      }),
      false,
    )
    assert.equal(
      mayEditStatusForm({
        audience: 'staff',
        viewerUserId: manager,
        subjectUserId: subject,
        isAppAdmin: true,
      }),
      true,
    )
  })

  it('allows app admin on every audience', () => {
    assert.equal(
      mayEditStatusForm({
        audience: 'manager',
        viewerUserId: subject,
        subjectUserId: subject,
        isAppAdmin: true,
      }),
      true,
    )
    assert.equal(
      mayEditStatusForm({
        audience: 'driver',
        viewerUserId: manager,
        subjectUserId: subject,
        isAppAdmin: true,
      }),
      true,
    )
  })

  it('allows admin.onboarding edit on a driver-only form', () => {
    assert.equal(
      mayEditStatusForm({
        audience: 'driver',
        viewerUserId: manager,
        subjectUserId: subject,
        hasOnboardingEdit: true,
      }),
      true,
    )
  })

  it('defaults blank audience to both for existing statuses', () => {
    assert.equal(
      mayEditStatusForm({
        audience: '',
        viewerUserId: subject,
        subjectUserId: subject,
      }),
      true,
    )
    assert.equal(
      mayEditStatusForm({
        audience: '',
        viewerUserId: manager,
        subjectUserId: subject,
      }),
      true,
    )
  })
})
