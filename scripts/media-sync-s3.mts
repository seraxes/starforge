/**
 * Backfill local `/media` blobs into the S3/Spaces bucket.
 * Does not flip STARFORGE_MEDIA_STORAGE — set S3_* and run before or after.
 *
 * Dry run (no writes):
 *   npm run media:sync-s3
 * Upload missing keys:
 *   npm run media:sync-s3 -- --apply
 * Upload then delete verified local copies:
 *   npm run media:sync-s3 -- --apply --delete-local
 */
import 'dotenv/config'

import { listAssetPlacements } from '../src/core/media/document-store.ts'
import {
  collectPrivateKeysFromPlacements,
  localMediaRootExists,
  runMediaSyncS3,
} from './lib/media-sync-s3.mts'

async function loadPrivateKeys(): Promise<Set<string>> {
  try {
    const rows = await listAssetPlacements()
    return collectPrivateKeysFromPlacements(rows)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.warn(`private-key lookup skipped (DB): ${message}`)
    console.warn('Falling back to forms/ path heuristic + S3_ACL for other keys.')
    return new Set()
  }
}

async function main() {
  const apply = process.argv.includes('--apply')
  const deleteLocal = process.argv.includes('--delete-local')

  if (deleteLocal && !apply) {
    console.error('--delete-local requires --apply.')
    process.exit(1)
  }

  if (!(await localMediaRootExists())) {
    console.error(`Local media root missing: expected ${process.cwd()}/media`)
    process.exit(1)
  }

  console.log(apply ? 'mode: apply' : 'mode: dry-run')
  if (deleteLocal) console.log('delete-local: yes (after verified put)')

  const privateKeys = await loadPrivateKeys()
  console.log(`private keys from DB: ${privateKeys.size}`)

  const result = await runMediaSyncS3({
    apply,
    deleteLocal,
    privateKeys,
    log: (line) => console.log(line),
  })

  console.log(
    [
      `upload-planned: ${result.upload}`,
      `skip: ${result.skip}`,
      `bucket-only: ${result.bucketOnly}`,
      `uploaded: ${result.uploaded}`,
      `deleted-local: ${result.deletedLocal}`,
      `failed: ${result.failed}`,
    ].join('  '),
  )

  if (result.failed > 0) process.exit(1)
}

main().catch((err) => {
  console.error('media-sync-s3 failed', err)
  process.exit(1)
})
