export type NotificationsDoorResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: 'disabled' }

export async function runNotificationsDoor<T>(
  isEnabled: boolean | (() => boolean | Promise<boolean>),
  work: () => T | Promise<T>,
): Promise<NotificationsDoorResult<T>> {
  const enabled = typeof isEnabled === 'function' ? await isEnabled() : isEnabled
  if (!enabled) return { ok: false, reason: 'disabled' }
  return { ok: true, value: await work() }
}
