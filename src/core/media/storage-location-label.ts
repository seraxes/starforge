/**
 * Client-safe labels for media blob presence (Local / S3 / both / missing).
 * Probe I/O stays in `storage-location.ts` (server-only).
 */

export type MediaBlobPresence = {
  local: boolean
  s3: boolean
  /** True when S3_* was complete enough to probe the bucket. */
  s3Probed: boolean
}

export type MediaStorageLocationKind = 'local' | 's3' | 'both' | 'missing'

/** Map presence flags to a library chip kind. */
export function mediaStorageLocationKind(presence: MediaBlobPresence): MediaStorageLocationKind {
  if (presence.local && presence.s3) return 'both'
  if (presence.local) return 'local'
  if (presence.s3Probed && presence.s3) return 's3'
  return 'missing'
}
