/** Which media popup opens for a page or group image. */
export function entityImageEditDialog(
  mediaId: string | null | undefined,
): 'library' | 'frame' {
  return (mediaId ?? '').trim() ? 'frame' : 'library'
}
