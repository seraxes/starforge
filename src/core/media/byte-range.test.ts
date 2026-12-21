import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  parseMediaContentRange,
  parseMediaRangeHeader,
  resolveMediaByteRange,
  s3RangeHeader,
} from './byte-range'

describe('parseMediaRangeHeader', () => {
  it('reads bytes=0-1 as a two-byte range', () => {
    assert.deepEqual(parseMediaRangeHeader('bytes=0-1'), {
      kind: 'request',
      request: { kind: 'start-end', start: 0, end: 1 },
    })
  })

  it('treats a missing header as a full-object read', () => {
    assert.deepEqual(parseMediaRangeHeader(null), { kind: 'absent' })
    assert.deepEqual(parseMediaRangeHeader(''), { kind: 'absent' })
  })

  it('ignores multipart and inverted ranges', () => {
    assert.deepEqual(parseMediaRangeHeader('bytes=0-1,3-4'), { kind: 'ignore' })
    assert.deepEqual(parseMediaRangeHeader('bytes=5-2'), { kind: 'ignore' })
    assert.deepEqual(parseMediaRangeHeader('items=0-1'), { kind: 'ignore' })
  })
})

describe('resolveMediaByteRange', () => {
  it('keeps bytes=0-1 inside a longer object', () => {
    assert.deepEqual(
      resolveMediaByteRange({ kind: 'start-end', start: 0, end: 1 }, 8),
      { start: 0, end: 1 },
    )
  })

  it('returns null when the range starts past the end', () => {
    assert.equal(
      resolveMediaByteRange({ kind: 'start-end', start: 8, end: 9 }, 8),
      null,
    )
    assert.equal(
      resolveMediaByteRange({ kind: 'start-open', start: 0 }, 0),
      null,
    )
  })
})

describe('s3RangeHeader', () => {
  it('formats the GetObject Range value', () => {
    assert.equal(
      s3RangeHeader({ kind: 'start-end', start: 0, end: 1 }),
      'bytes=0-1',
    )
    assert.equal(s3RangeHeader({ kind: 'start-open', start: 4 }), 'bytes=4-')
    assert.equal(s3RangeHeader({ kind: 'suffix', suffix: 2 }), 'bytes=-2')
  })
})

describe('parseMediaContentRange', () => {
  it('reads an S3 Content-Range', () => {
    assert.deepEqual(parseMediaContentRange('bytes 0-1/12'), {
      start: 0,
      end: 1,
      size: 12,
    })
  })
})
