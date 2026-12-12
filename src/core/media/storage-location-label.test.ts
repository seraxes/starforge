/**
 * Media blob presence → Local / S3 / both / missing.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { mediaStorageLocationKind } from './storage-location-label'

describe('mediaStorageLocationKind', () => {
  it('returns both when local and s3 are present', () => {
    assert.equal(
      mediaStorageLocationKind({ local: true, s3: true, s3Probed: true }),
      'both',
    )
  })

  it('returns local when only disk has the blob', () => {
    assert.equal(
      mediaStorageLocationKind({ local: true, s3: false, s3Probed: true }),
      'local',
    )
    assert.equal(
      mediaStorageLocationKind({ local: true, s3: false, s3Probed: false }),
      'local',
    )
  })

  it('returns s3 only when the bucket was probed and has the object', () => {
    assert.equal(
      mediaStorageLocationKind({ local: false, s3: true, s3Probed: true }),
      's3',
    )
  })

  it('returns missing when neither side has the blob', () => {
    assert.equal(
      mediaStorageLocationKind({ local: false, s3: false, s3Probed: true }),
      'missing',
    )
    assert.equal(
      mediaStorageLocationKind({ local: false, s3: false, s3Probed: false }),
      'missing',
    )
  })
})
