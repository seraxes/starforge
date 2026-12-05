/**
 * product:fleet public-door gate.
 *
 * Callers inject the enabled flag (or a thunk) so unit tests do not need Site Settings.
 * When Fleet is off, this returns immediately and never runs `work`.
 */

export type FleetDoorResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: 'disabled' }

/**
 * Run Fleet work only when the pack is on.
 * Off → `{ ok: false, reason: 'disabled' }` with no side effects.
 */
export async function runFleetDoor<T>(
  isEnabled: boolean | (() => boolean | Promise<boolean>),
  work: () => T | Promise<T>,
): Promise<FleetDoorResult<T>> {
  const enabled = typeof isEnabled === 'function' ? await isEnabled() : isEnabled
  if (!enabled) return { ok: false, reason: 'disabled' }
  return { ok: true, value: await work() }
}
