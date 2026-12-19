/**
 * Organizer media library — client-safe gates and hrefs.
 * Media owns the store. Events registers who may open a library.
 */

export const PUBLIC_ACCOUNT_MEDIA_PATH = '/account/media'

export function publicAccountMediaHref(ownerUserId?: string): string {
  const owner = String(ownerUserId ?? '').trim()
  if (!owner) return PUBLIC_ACCOUNT_MEDIA_PATH
  return `${PUBLIC_ACCOUNT_MEDIA_PATH}?owner=${encodeURIComponent(owner)}`
}

export function organizerLibraryOwnerFromQuery(raw: unknown): string {
  return String(raw ?? '').trim()
}

/**
 * Open a library: staff, the owner, or a standing-team manager of that owner.
 * Ordinary members stay on MemberMediaPicker uploads.
 */
export function decideViewerMayOpenOrganizerLibrary(input: {
  isStaff: boolean
  viewerUserId: string | null | undefined
  ownerUserId: string | null | undefined
  isOwnerOrganizer: boolean
  isStandingManager: boolean
}): boolean {
  if (input.isStaff) return true
  const viewerUserId = String(input.viewerUserId ?? '').trim()
  const ownerUserId = String(input.ownerUserId ?? '').trim()
  if (!viewerUserId || !ownerUserId) return false
  if (viewerUserId === ownerUserId) return Boolean(input.isOwnerOrganizer)
  return Boolean(input.isStandingManager)
}

/** Folder create / rename / delete stays with the organizer. Managers are refused. */
export function decideViewerMayManageOrganizerFolders(input: {
  isStaff: boolean
  viewerUserId: string | null | undefined
  ownerUserId: string | null | undefined
  isOwnerOrganizer: boolean
}): boolean {
  if (input.isStaff) return true
  const viewerUserId = String(input.viewerUserId ?? '').trim()
  const ownerUserId = String(input.ownerUserId ?? '').trim()
  if (!viewerUserId || !ownerUserId) return false
  if (viewerUserId !== ownerUserId) return false
  return Boolean(input.isOwnerOrganizer)
}

/** Upload and pick: anyone who may open that library. */
export function decideViewerMayUploadToOrganizerLibrary(input: {
  isStaff: boolean
  viewerUserId: string | null | undefined
  ownerUserId: string | null | undefined
  isOwnerOrganizer: boolean
  isStandingManager: boolean
}): boolean {
  return decideViewerMayOpenOrganizerLibrary(input)
}

/** Organizer UI never offers Decode to WebP or Resize. */
export function organizerLibraryShowsEncodeToggles(): boolean {
  return false
}

export function organizerLibraryForcesPipeline(): {
  decodeToWebp: true
  resize: true
} {
  return { decodeToWebp: true, resize: true }
}
