/**
 * How long one story stays on screen before the next.
 * A later slice will play a video through, capped around 24 seconds.
 * Until then every story uses this frame.
 */
export const STORY_FRAME_MS = 8_000

/**
 * The story that plays after `currentId`, or null when `currentId` is last
 * or missing (the viewer closes).
 */
export function storyAfterFrame(
  ids: readonly string[],
  currentId: string,
): string | null {
  const index = ids.indexOf(currentId)
  if (index < 0) return null
  const next = ids[index + 1]
  return next ?? null
}
