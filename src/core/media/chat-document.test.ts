import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  chatDocumentContentDisposition,
  decideChatDocumentUpload,
  pdfBytesMatch,
  sniffChatDocumentMime,
} from './chat-document'

const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])
const TEXT_BYTES = new TextEncoder().encode('hello chat\n')
const DOCX_BYTES = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])
const SVG_BYTES = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
const FAKE_PDF_BYTES = new TextEncoder().encode('not a pdf')

describe('chat document sniff', () => {
  it('accepts a PDF whose bytes match %PDF and plain text', () => {
    assert.equal(pdfBytesMatch(PDF_BYTES), true)
    assert.equal(sniffChatDocumentMime(PDF_BYTES), 'application/pdf')
    assert.deepEqual(
      decideChatDocumentUpload({
        mime: 'application/pdf',
        name: 'note.pdf',
        bytes: PDF_BYTES,
      }),
      { ok: true, mime: 'application/pdf' },
    )
    assert.deepEqual(
      decideChatDocumentUpload({
        mime: 'text/plain',
        name: 'note.txt',
        bytes: TEXT_BYTES,
      }),
      { ok: true, mime: 'text/plain' },
    )
    assert.equal(
      chatDocumentContentDisposition('note.pdf'),
      'attachment; filename="note.pdf"',
    )
  })

  it('refuses a DOCX, an SVG, and a file named .pdf whose bytes are not a PDF', () => {
    assert.equal(sniffChatDocumentMime(DOCX_BYTES), null)
    assert.equal(sniffChatDocumentMime(SVG_BYTES), null)
    assert.equal(pdfBytesMatch(FAKE_PDF_BYTES), false)
    assert.deepEqual(
      decideChatDocumentUpload({
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        name: 'note.docx',
        bytes: DOCX_BYTES,
      }),
      { ok: false },
    )
    assert.deepEqual(
      decideChatDocumentUpload({
        mime: 'image/svg+xml',
        name: 'icon.svg',
        bytes: SVG_BYTES,
      }),
      { ok: false },
    )
    assert.deepEqual(
      decideChatDocumentUpload({
        mime: 'application/pdf',
        name: 'note.pdf',
        bytes: FAKE_PDF_BYTES,
      }),
      { ok: false },
    )
    assert.deepEqual(
      decideChatDocumentUpload({
        mime: 'application/pdf',
        name: 'note.pdf',
        bytes: TEXT_BYTES,
      }),
      { ok: false },
    )
  })
})
