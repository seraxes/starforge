import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { mediaS3SyncSummary, planMediaSyncKeys } from './sync-s3'

describe('mediaS3SyncSummary', () => {
  it('pass: reports already-synced files when nothing needs upload', () => {
    const summary = mediaS3SyncSummary({
      upload: 0,
      skip: 4,
      bucketOnly: 0,
      uploaded: 0,
      deletedLocal: 0,
      failed: 0,
    })
    assert.equal(summary.ok, true)
    assert.match(summary.message ?? '', /Already synced: 4/)
  })

  it('pass: reports uploaded and skipped counts', () => {
    const summary = mediaS3SyncSummary({
      upload: 2,
      skip: 3,
      bucketOnly: 1,
      uploaded: 2,
      deletedLocal: 0,
      failed: 0,
    })
    assert.equal(summary.ok, true)
    assert.equal(summary.message, 'Uploaded 2. Skipped 3 already in the bucket.')
  })

  it('fail: reports failed uploads', () => {
    const summary = mediaS3SyncSummary({
      upload: 2,
      skip: 1,
      bucketOnly: 0,
      uploaded: 1,
      deletedLocal: 0,
      failed: 1,
    })
    assert.equal(summary.ok, false)
    assert.match(summary.error ?? '', /Failed 1/)
  })
})

describe('planMediaSyncKeys skip already synced', () => {
  it('pass: skips keys already in the bucket', () => {
    const plan = planMediaSyncKeys(['a.webp', 'b.webp'], ['a.webp'])
    assert.deepEqual(plan.upload, ['b.webp'])
    assert.deepEqual(plan.skip, ['a.webp'])
  })
})
