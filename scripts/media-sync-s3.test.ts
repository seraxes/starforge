/**
 * Local → S3 media sync planner unit tests.
 */
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import {
  collectPrivateKeysFromPlacements,
  listLocalMediaKeys,
  mimeTypeForMediaKey,
  planMediaSyncKeys,
  resolveObjectAcl,
} from './lib/media-sync-s3.mts'

describe('planMediaSyncKeys', () => {
  it('uploads local keys missing from the bucket', () => {
    const plan = planMediaSyncKeys(
      ['logos/a.webp', 'logos/_derivatives/a-card.webp', 'general/b.png'],
      ['logos/a.webp'],
    )
    assert.deepEqual(plan.upload, ['general/b.png', 'logos/_derivatives/a-card.webp'])
    assert.deepEqual(plan.skip, ['logos/a.webp'])
    assert.deepEqual(plan.bucketOnly, [])
  })

  it('reports bucket-only keys without treating them as uploads', () => {
    const plan = planMediaSyncKeys(['a.webp'], ['a.webp', 'orphan/remote.webp'])
    assert.deepEqual(plan.upload, [])
    assert.deepEqual(plan.skip, ['a.webp'])
    assert.deepEqual(plan.bucketOnly, ['orphan/remote.webp'])
  })

  it('ignores blank keys and sorts output', () => {
    const plan = planMediaSyncKeys(['z.webp', '', 'a.webp'], ['', 'z.webp'])
    assert.deepEqual(plan.upload, ['a.webp'])
    assert.deepEqual(plan.skip, ['z.webp'])
  })

  it('uploads video delivery and poster keys on the same dry-run plan', () => {
    const plan = planMediaSyncKeys(
      [
        'general/clip.mp4',
        'general/_derivatives/clip-thumbnail.webp',
        'logos/a.webp',
      ],
      ['logos/a.webp'],
    )
    assert.deepEqual(plan.upload, [
      'general/_derivatives/clip-thumbnail.webp',
      'general/clip.mp4',
    ])
    assert.deepEqual(plan.skip, ['logos/a.webp'])
    assert.deepEqual(plan.bucketOnly, [])
  })

  it('skips video keys already in the bucket on the same apply plan', () => {
    const plan = planMediaSyncKeys(
      ['general/clip.mp4', 'general/_derivatives/clip-thumbnail.webp'],
      ['general/clip.mp4', 'general/_derivatives/clip-thumbnail.webp'],
    )
    assert.deepEqual(plan.upload, [])
    assert.deepEqual(plan.skip, [
      'general/_derivatives/clip-thumbnail.webp',
      'general/clip.mp4',
    ])
  })
})

describe('mimeTypeForMediaKey', () => {
  it('maps common media extensions', () => {
    assert.equal(mimeTypeForMediaKey('x/photo.webp'), 'image/webp')
    assert.equal(mimeTypeForMediaKey('x/doc.PDF'), 'application/pdf')
    assert.equal(mimeTypeForMediaKey('x/clip.mp4'), 'video/mp4')
    assert.equal(mimeTypeForMediaKey('x/clip.webm'), 'video/webm')
    assert.equal(mimeTypeForMediaKey('x/clip.mov'), 'video/quicktime')
    assert.equal(mimeTypeForMediaKey('x/unknown.bin'), 'application/octet-stream')
  })
})

describe('resolveObjectAcl', () => {
  it('forces private for DB private keys and forms/ prefix', () => {
    const privateKeys = new Set(['secret/file.pdf'])
    assert.equal(resolveObjectAcl('secret/file.pdf', privateKeys, 'public-read'), 'private')
    assert.equal(resolveObjectAcl('forms/resp.pdf', new Set(), 'public-read'), 'private')
    assert.equal(resolveObjectAcl('logos/a.webp', new Set(), 'public-read'), 'public-read')
    assert.equal(resolveObjectAcl('logos/a.webp', new Set(), 'private'), 'private')
  })
})

describe('collectPrivateKeysFromPlacements', () => {
  it('includes original and derivative paths for private rows', () => {
    const keys = collectPrivateKeysFromPlacements([
      {
        path: 'forms/a.pdf',
        folder: 'forms',
        private: true,
        sizes: {
          thumbnail: { path: 'forms/_derivatives/a-thumbnail.webp' },
        },
      },
      {
        path: 'logos/public.webp',
        folder: null,
        private: false,
      },
    ])
    assert.equal(keys.has('forms/a.pdf'), true)
    assert.equal(keys.has('forms/_derivatives/a-thumbnail.webp'), true)
    assert.equal(keys.has('logos/public.webp'), false)
  })
})

describe('listLocalMediaKeys', () => {
  it('includes video delivery and poster keys from disk', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'sf-media-sync-'))
    try {
      await mkdir(path.join(root, 'general', '_derivatives'), { recursive: true })
      await writeFile(path.join(root, 'general', 'clip.mp4'), Buffer.from('mp4'))
      await writeFile(
        path.join(root, 'general', '_derivatives', 'clip-thumbnail.webp'),
        Buffer.from('webp'),
      )
      await writeFile(path.join(root, 'logos.webp'), Buffer.from('img'))
      const keys = await listLocalMediaKeys(root)
      assert.deepEqual(keys, [
        'general/_derivatives/clip-thumbnail.webp',
        'general/clip.mp4',
        'logos.webp',
      ])
    } finally {
      await rm(root, { recursive: true, force: true }).catch(() => {})
    }
  })
})
