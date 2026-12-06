/**
 * Pure allow check for the member albums CreateAlbumForm.
 * Same rule SocialMemberFeedPage used when albums lived on the page.
 */
export function memberAlbumsViewerIsOwner(
  sessionUserId: string | null | undefined,
  ownerUserId: string,
): boolean {
  const session = (sessionUserId ?? '').trim()
  const owner = ownerUserId.trim()
  return Boolean(session && session === owner)
}
