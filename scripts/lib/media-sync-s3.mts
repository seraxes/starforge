/**
 * CLI re-export of the Core local → S3 media backfill.
 * App code imports `@/core/media/sync-s3`.
 */
export {
  collectPrivateKeysFromPlacements,
  createMediaSyncS3Client,
  listBucketMediaKeys,
  listLocalMediaKeys,
  localMediaRootExists,
  mediaS3SyncSummary,
  mimeTypeForMediaKey,
  planMediaSyncKeys,
  resolveObjectAcl,
  runMediaSyncS3,
} from '../../src/core/media/sync-s3.ts'
export type {
  MediaSyncKeyPlan,
  MediaSyncOptions,
  MediaSyncResult,
} from '../../src/core/media/sync-s3.ts'
