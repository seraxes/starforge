import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  claimFrameEditor,
  frameClaimAction,
  planFrameEditorClaim,
  subscribeFrameEditorClaim,
  type FrameOverlayDialog,
} from './frame-overlay'

function pair(openFrame = false, openLibrary = false): FrameOverlayDialog[] {
  return [
    { id: 'avatar', kind: 'frame', open: openFrame },
    { id: 'avatar-library', kind: 'library', open: openLibrary },
    { id: 'cover', kind: 'frame', open: false },
    { id: 'cover-library', kind: 'library', open: false },
  ]
}

describe('frame editor claim', () => {
  it('opens one Adjust dialog and closes the other editor and both libraries first', () => {
    const start = pair(true, true)
    start[2] = { ...start[2], open: true }
    const plan = planFrameEditorClaim(start, 'cover')

    assert.equal(plan.beforeOpen.find((dialog) => dialog.id === 'avatar')?.open, false)
    assert.equal(plan.beforeOpen.find((dialog) => dialog.id === 'avatar-library')?.open, false)
    assert.equal(plan.beforeOpen.find((dialog) => dialog.id === 'cover')?.open, true)
    assert.deepEqual(
      plan.beforeOpen.map((dialog) => dialog.id),
      start.map((dialog) => dialog.id),
    )

    assert.deepEqual(
      plan.afterOpen.filter((dialog) => dialog.open).map((dialog) => dialog.id),
      ['cover'],
    )
    assert.equal(frameClaimAction({ id: 'cover', kind: 'frame' }, 'cover', 'close'), 'leave')
    assert.equal(frameClaimAction({ id: 'cover', kind: 'frame' }, 'cover', 'open'), 'open')
    assert.equal(frameClaimAction({ id: 'avatar', kind: 'frame' }, 'cover', 'close'), 'close')
    assert.equal(
      frameClaimAction({ id: 'avatar-library', kind: 'library' }, 'cover', 'close'),
      'close',
    )
  })

  it('a second upload leaves only the new frame editor open', () => {
    const afterAvatar = planFrameEditorClaim(pair(), 'avatar').afterOpen
    assert.deepEqual(
      afterAvatar.filter((dialog) => dialog.open).map((dialog) => dialog.id),
      ['avatar'],
    )

    const second = planFrameEditorClaim(afterAvatar, 'cover')
    assert.equal(second.beforeOpen.find((dialog) => dialog.id === 'avatar')?.open, false)
    assert.equal(second.beforeOpen.find((dialog) => dialog.id === 'cover')?.open, false)
    assert.deepEqual(
      second.afterOpen.filter((dialog) => dialog.open).map((dialog) => dialog.id),
      ['cover'],
    )
  })

  it('does not open a dialog for a blank id or a library id', () => {
    const open = pair(true, true)
    const blank = planFrameEditorClaim(open, ' ')
    assert.ok(blank.beforeOpen.every((dialog) => dialog.open === false))
    assert.ok(blank.afterOpen.every((dialog) => dialog.open === false))

    const library = planFrameEditorClaim(open, 'avatar-library')
    assert.ok(library.afterOpen.every((dialog) => dialog.open === false))
    assert.equal(
      frameClaimAction({ id: 'avatar', kind: 'library' }, 'avatar', 'open'),
      'leave',
    )
    assert.equal(
      frameClaimAction({ id: 'avatar', kind: 'library' }, 'avatar', 'close'),
      'close',
    )
  })

  it('tells every listener to close before any listener opens', () => {
    const log: string[] = []
    const offA = subscribeFrameEditorClaim((id, phase) => log.push(`a:${phase}:${id}`))
    const offB = subscribeFrameEditorClaim((id, phase) => log.push(`b:${phase}:${id}`))
    try {
      claimFrameEditor('  ')
      assert.deepEqual(log, [])
      claimFrameEditor('avatar')
      assert.deepEqual(log, [
        'a:close:avatar',
        'b:close:avatar',
        'a:open:avatar',
        'b:open:avatar',
      ])
    } finally {
      offA()
      offB()
    }
  })
})
