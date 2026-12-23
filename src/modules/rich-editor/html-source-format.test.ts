import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { sanitizeRichHtml } from './sanitize'
import {
  htmlSourceMatchesDocument,
  pickHtmlSourceView,
} from './html-source-format'

describe('htmlSourceMatchesDocument', () => {
  it('treats Enter between tags as the same document', () => {
    assert.equal(
      htmlSourceMatchesDocument('<p>Hello</p>\n<p>World</p>', '<p>Hello</p><p>World</p>'),
      true,
    )
  })

  it('rejects a source whose content changed', () => {
    assert.equal(
      htmlSourceMatchesDocument('<p>Hello</p>\n<p>World</p>', '<p>Hello</p><p>Other</p>'),
      false,
    )
  })
})

describe('pickHtmlSourceView', () => {
  it('keeps formatted source after a compact visual serialize', () => {
    const source = '<p>Hello</p>\n<p>World</p>'
    assert.equal(pickHtmlSourceView(source, '<p>Hello</p><p>World</p>'), source)
  })

  it('falls back to the visual document when the source is stale', () => {
    assert.equal(
      pickHtmlSourceView('<p>Old</p>\n<p>Copy</p>', '<p>New</p><p>Copy</p>'),
      '<p>New</p><p>Copy</p>',
    )
  })
})

describe('sanitizeRichHtml source newlines', () => {
  it('keeps Enter between tags', () => {
    assert.equal(sanitizeRichHtml('<p>Hello</p>\n<p>World</p>'), '<p>Hello</p>\n<p>World</p>')
  })

  it('still strips script when the source is formatted', () => {
    const out = sanitizeRichHtml('<p>Hello</p>\n<script>alert(1)</script>\n<p>World</p>')
    assert.equal(out.includes('\n'), true)
    assert.doesNotMatch(out, /script/i)
  })
})
