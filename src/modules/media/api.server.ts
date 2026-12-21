/**
 * product:media server API — resolve helpers for the sf_media_* document store.
 *
 * Import from Server Components / route handlers / actions only.
 * Client UI must use `@/modules/media/api` (picker + pure helpers).
 *
 *   import { resolveMediaById } from '@/modules/media/api.server'
 */
import 'server-only'

export { listPublicStickerAssets } from '@/core/media/document-store'
export {
  findMediaById,
  listMedia,
  listMediaTagOptions,
  preferredMediaUrl,
  resolveMediaBind,
  resolveMediaById,
  toResolvedMedia,
} from '@/core/media/resolve'
export type { MediaSizeName, MediaTagOption, ResolvedMedia } from '@/core/media/resolve'

/** Member upload ledger — check ownership before storing a member-supplied `mediaId`. */
export {
  MEMBER_UPLOAD_HOURLY_LIMIT,
  MEMBER_UPLOAD_MAX_BYTES,
  findMediaOwnerByMediaId,
  findMemberMediaOwner,
  listMemberMedia,
  listMemberMediaOwnersByContext,
  listMemberMediaOwnersForUser,
  listOrganizerLibraryMedia,
  memberOwnsMedia,
  setMemberMediaContext,
} from './member'
export type { MemberMediaOwnerRow } from './member'
export { removeMediaAsset } from '@/core/media/ingest'
export { ingestChatDraftDocument } from './chat-document-ingest'
export type { ChatDraftDocumentResult } from './chat-document-ingest'
export { ingestMemberVideoUpload } from './member-video-ingest'
export type { MemberVideoUploadResult } from './member-video-ingest'
export {
  CHAT_DOCUMENT_MAX_BYTES,
  chatDocumentContentDisposition,
  decideChatDocumentUpload,
  isChatDocumentMime,
} from '@/core/media/chat-document'
export { registerOrganizerMediaLibraryGate } from './organizer-access-server'

/** Pure frame helpers. Client UI keeps using `@/modules/media/api`. */
export {
  DEFAULT_IMAGE_FRAME,
  normalizeImageFrame,
  parseImageFrameJson,
  type ImageFrame,
} from './image-frame'
