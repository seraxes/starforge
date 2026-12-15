import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { cogOutsideClickDismisses } from './settings-dismiss'

describe('cogOutsideClickDismisses', () => {
  it('closes when the click is off the popup', () => {
    assert.equal(
      cogOutsideClickDismisses({
        insidePopup: false,
        insideTrigger: false,
        insideNestedOverlay: false,
      }),
      true,
    )
  })

  it('stays open when the click is inside the popup (failure path)', () => {
    assert.equal(
      cogOutsideClickDismisses({
        insidePopup: true,
        insideTrigger: false,
        insideNestedOverlay: false,
      }),
      false,
    )
  })

  it('stays open when the click is on the cog trigger (failure path)', () => {
    assert.equal(
      cogOutsideClickDismisses({
        insidePopup: false,
        insideTrigger: true,
        insideNestedOverlay: false,
      }),
      false,
    )
  })

  it('stays open when a media picker or confirm is the click target (failure path)', () => {
    assert.equal(
      cogOutsideClickDismisses({
        insidePopup: false,
        insideTrigger: false,
        insideNestedOverlay: true,
      }),
      false,
    )
  })
})
