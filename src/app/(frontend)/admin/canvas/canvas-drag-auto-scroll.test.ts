import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  CANVAS_DRAG_SCROLL_EDGE_PX,
  CANVAS_DRAG_SCROLL_MAX_PX,
  canvasDragScrollDelta,
} from './canvas-drag-auto-scroll'

describe('canvasDragScrollDelta', () => {
  const height = 800
  const edge = CANVAS_DRAG_SCROLL_EDGE_PX
  const max = CANVAS_DRAG_SCROLL_MAX_PX

  it('returns 0 in the middle of the viewport', () => {
    assert.equal(canvasDragScrollDelta(height / 2, height, edge, max), 0)
    assert.equal(canvasDragScrollDelta(edge, height, edge, max), 0)
    assert.equal(canvasDragScrollDelta(height - edge, height, edge, max), 0)
  })

  it('scrolls up when near the top, faster closer to the edge', () => {
    const near = canvasDragScrollDelta(edge - 1, height, edge, max)
    const midBand = canvasDragScrollDelta(edge / 2, height, edge, max)
    const top = canvasDragScrollDelta(0, height, edge, max)
    assert.ok(near < 0)
    assert.ok(midBand < near)
    assert.equal(top, -max)
  })

  it('scrolls down when near the bottom, faster closer to the edge', () => {
    const near = canvasDragScrollDelta(height - edge + 1, height, edge, max)
    const midBand = canvasDragScrollDelta(height - edge / 2, height, edge, max)
    const bottom = canvasDragScrollDelta(height, height, edge, max)
    assert.ok(near > 0)
    assert.ok(midBand > near)
    assert.equal(bottom, max)
  })

  it('fails closed on bad viewport or pointer values', () => {
    assert.equal(canvasDragScrollDelta(0, 0, edge, max), 0)
    assert.equal(canvasDragScrollDelta(10, -100, edge, max), 0)
    assert.equal(canvasDragScrollDelta(Number.NaN, height, edge, max), 0)
    assert.equal(canvasDragScrollDelta(0, Number.NaN, edge, max), 0)
  })
})
