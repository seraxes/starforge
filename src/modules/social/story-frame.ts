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

/**
 * Milliseconds left before `deadlineMs`. `0` means the frame is over
 * (or the inputs are not numbers). Pause stores this and resumes from it.
 */
export function storyFrameRemaining(deadlineMs: number, nowMs: number): number {
  if (!Number.isFinite(deadlineMs) || !Number.isFinite(nowMs)) return 0
  const left = deadlineMs - nowMs
  return left > 0 ? left : 0
}
