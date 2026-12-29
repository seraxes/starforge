/**
 * Admin library file kinds (phase 2a).
 * Images stay as they are today. Documents match the Forms built-in allowlist
 * (PDF, Word, plain text) — see `FORM_FILE_DEFAULT_ACCEPT` in form-upload.ts.
 * Client-safe: no Payload, no `server-only`.
 */

import { isPrivateFormMedia } from './privacy'

/** Allowed per-page sizes for `/admin/media` (mosaic / list). */
export const MEDIA_LIBRARY_PAGE_SIZES = [50, 100, 200] as const

export type MediaLibraryPageSize = (typeof MEDIA_LIBRARY_PAGE_SIZES)[number]

/** Default page size for `/admin/media`. */
export const MEDIA_LIBRARY_PAGE_SIZE: MediaLibraryPageSize = 50

/** Upper bound for `listMedia` when the library requests a page size. */
export const MEDIA_LIBRARY_PAGE_SIZE_MAX: MediaLibraryPageSize = 200

/** Parse `?perPage=` into an allowed library page size. */
export function parseMediaLibraryPageSize(raw: string | undefined): MediaLibraryPageSize {
  const n = Number(raw)
  if (n === 50 || n === 100 || n === 200) return n
  return MEDIA_LIBRARY_PAGE_SIZE
}

/**
 * Admin library `<input accept>`. `image/*` keeps today's image uploads.
 * Document tokens match Forms (SVG is never included).
 */
export const ADMIN_LIBRARY_ACCEPT =
  'image/*,application/pdf,text/plain,.txt,.doc,.docx,.json,application/json,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document'

/** Admin library upload accept: images, documents, and standing video types. */
export const ADMIN_LIBRARY_UPLOAD_ACCEPT =
  `${ADMIN_LIBRARY_ACCEPT},video/mp4,video/webm,video/quicktime,.mp4,.m4v,.webm,.mov,.qt`

const VIDEO_EXT = new Set(['.mp4', '.m4v', '.webm', '.mov', '.qt'])

const DOC_MIME = new Set([
  'application/pdf',
  'text/plain',
  'application/json',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
])

const EXT_MIME: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.json': 'application/json',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.qt': 'video/quicktime',
}

const IMAGE_EXT = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.avif',
  '.bmp',
  '.tif',
  '.tiff',
])

function fileExt(fileName: string): string {
  const name = (fileName || '').toLowerCase()
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot) : ''
}

export function isSvgUpload(mimeType: string, fileName: string): boolean {
  const mime = (mimeType || '').toLowerCase()
  const ext = fileExt(fileName)
  return mime === 'image/svg+xml' || mime === 'image/svg' || ext === '.svg' || ext === '.svgz'
}

/** Best MIME when the browser sends an empty or generic type. */
export function resolveAdminLibraryMime(mimeType: string, fileName: string): string {
  const mime = (mimeType || '').toLowerCase()
  if (mime && mime !== 'application/octet-stream') return mime
  return EXT_MIME[fileExt(fileName)] || mime || 'application/octet-stream'
}

/** Client hint that a library file should take the dedicated video route. */
export function isAdminLibraryVideoFile(mimeType: string, fileName: string): boolean {
  const mime = resolveAdminLibraryMime(mimeType, fileName)
  const ext = fileExt(fileName)
  if (mime === 'video/mp4' || mime === 'video/webm' || mime === 'video/quicktime') {
    return true
  }
  if (mime === 'video/x-m4v' || mime === 'video/mov') return true
  return VIDEO_EXT.has(ext)
}

/**
 * Admin library allow check.
 * `documents: false` (MediaPicker) keeps image-only uploads.
 * `documents: true` (`/admin/media`) also allows the Forms document types.
 * `video: true` allows the standing video types on the library upload form.
 */
export function isAdminLibraryUploadAllowed(
  mimeType: string,
  fileName: string,
  opts?: { documents?: boolean; video?: boolean },
): boolean {
  if (isSvgUpload(mimeType, fileName)) return false
  const mime = resolveAdminLibraryMime(mimeType, fileName)
  const ext = fileExt(fileName)
  if (opts?.video && isAdminLibraryVideoFile(mimeType, fileName)) return true
  if (DOC_MIME.has(mime)) return Boolean(opts?.documents)
  if (mime.startsWith('image/')) return true
  if (IMAGE_EXT.has(ext)) return true
  if (!opts?.documents) return false
  const mapped = EXT_MIME[ext]
  return Boolean(mapped && DOC_MIME.has(mapped))
}

/** First library file from a drop / picker, including documents and video when asked. */
export function firstAcceptedAdminLibraryFile(
  files: FileList | readonly File[] | null | undefined,
  opts?: { documents?: boolean; video?: boolean },
): File | undefined {
  if (!files || !('length' in files) || files.length <= 0) return undefined
  for (const file of Array.from(files as ArrayLike<File>)) {
    if (isAdminLibraryUploadAllowed(file.type, file.name, opts)) return file
  }
  return undefined
}

export type MediaLibraryPreviewKind = 'image' | 'pdf' | 'doc' | 'text' | 'video' | 'file'

/** How the library card / lightbox should render a file. SVG is never an `<img>`. */
export function mediaLibraryPreviewKind(
  mimeType?: string | null,
  fileName?: string | null,
): MediaLibraryPreviewKind {
  const mime = (mimeType || '').toLowerCase()
  const name = fileName || ''
  const ext = fileExt(name)
  if (isSvgUpload(mime, name)) return 'file'
  if (mime === 'application/pdf' || ext === '.pdf') return 'pdf'
  if (mime === 'text/plain' || ext === '.txt') return 'text'
  if (
    mime === 'application/msword' ||
    mime ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    ext === '.doc' ||
    ext === '.docx'
  ) {
    return 'doc'
  }
  if (mime.startsWith('video/') || VIDEO_EXT.has(ext)) return 'video'
  if (mime.startsWith('image/') || IMAGE_EXT.has(ext)) return 'image'
  return 'file'
}

/** Playback URL for a stored library video. Range seek stays on `/api/media`. */
export function mediaVideoPlaybackSrc(id: string): string {
  const mediaId = id.trim()
  return mediaId ? `/api/media/${encodeURIComponent(mediaId)}` : ''
}

/** Poster thumbnail URL for a stored library video. Same serve gate as playback. */
export function mediaVideoPosterSrc(id: string): string {
  const src = mediaVideoPlaybackSrc(id)
  return src ? `${src}?variant=thumbnail` : ''
}

export type MediaPickerKind = 'image' | 'video' | 'pdf'

/** Image pickers stay image-only. Video lists clips. PDF lists library PDFs. */
export function mediaPickerShowsDoc(
  kind: MediaPickerKind,
  mimeType?: string | null,
  fileName?: string | null,
): boolean {
  const preview = mediaLibraryPreviewKind(mimeType, fileName)
  if (kind === 'video') return preview === 'video'
  if (kind === 'pdf') return preview === 'pdf'
  return preview !== 'video'
}

/**
 * App-admin URL for private / form files. Public files return null so callers
 * keep the Payload asset URL. `inline` asks the attachment route to display
 * images and PDFs instead of forcing a download. SVG stays an attachment.
 */
export function mediaAdminFileHref(
  doc: { id: string; folder?: string | null; private?: boolean | null },
  opts?: { inline?: boolean },
): string | null {
  if (!isPrivateFormMedia(doc)) return null
  const q = opts?.inline ? '?inline=1' : ''
  return `/api/admin/form-attachments/${encodeURIComponent(doc.id)}${q}`
}
