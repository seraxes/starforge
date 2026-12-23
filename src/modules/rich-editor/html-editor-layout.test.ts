import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  HTML_EDITOR_DEFAULT_HEIGHT,
  HTML_EDITOR_FILL_MIN,
  HTML_EDITOR_MIN_HEIGHT,
  clampHtmlEditorHeight,
  htmlEditorFillHeight,
  htmlEditorMaxHeight,
  htmlEditorPopupSize,
} from './html-editor-layout'

describe('clampHtmlEditorHeight', () => {
  it('keeps a height inside the min/max band', () => {
    assert.equal(clampHtmlEditorHeight(420, 160, 800), 420)
  })

  it('rejects NaN and out-of-range heights', () => {
    assert.equal(clampHtmlEditorHeight(Number.NaN, 160, 800), 160)
    assert.equal(clampHtmlEditorHeight(40, 160, 800), 160)
    assert.equal(clampHtmlEditorHeight(1200, 160, 800), 800)
  })
})

describe('htmlEditorFillHeight', () => {
  it('fills the window from the viewport height', () => {
    assert.equal(
      htmlEditorFillHeight({ viewportHeight: 900, editorTop: 220, bottomPad: 16 }),
      868,
    )
    assert.equal(
      htmlEditorFillHeight({ viewportHeight: 900, editorTop: 880, bottomPad: 16 }),
      868,
    )
  })

  it('does not collapse to a one-line pane when the viewport is unusable', () => {
    assert.equal(
      htmlEditorFillHeight({
        viewportHeight: Number.NaN,
        editorTop: 100,
      }),
      HTML_EDITOR_FILL_MIN,
    )
    assert.equal(
      htmlEditorFillHeight({ viewportHeight: 200, bottomPad: 16 }),
      HTML_EDITOR_FILL_MIN,
    )
  })
})

describe('htmlEditorMaxHeight', () => {
  it('caps growth to the viewport', () => {
    assert.equal(htmlEditorMaxHeight(900, 16), 868)
  })

  it('falls back when the viewport is unusable', () => {
    assert.equal(htmlEditorMaxHeight(0), HTML_EDITOR_DEFAULT_HEIGHT)
    assert.equal(htmlEditorMaxHeight(Number.NaN), HTML_EDITOR_DEFAULT_HEIGHT)
    assert.ok(htmlEditorMaxHeight(100) >= HTML_EDITOR_MIN_HEIGHT)
  })
})

describe('htmlEditorPopupSize', () => {
  it('opens a large window inside the viewport', () => {
    const size = htmlEditorPopupSize(1400, 900)
    assert.equal(size.width, 960)
    assert.equal(size.height, 774)
  })

  it('stays usable on a small viewport', () => {
    const size = htmlEditorPopupSize(320, 240)
    assert.equal(size.width, 360)
    assert.equal(size.height, 280)
  })
})
