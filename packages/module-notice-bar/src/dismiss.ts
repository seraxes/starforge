/** Browser key for a dismissed notice bar. Value is `noticeDismissToken`. */
export const NOTICE_DISMISS_STORAGE_KEY = 'sf-notice-bar-dismissed'

const listeners = new Set<() => void>()

function emitNoticeDismiss(): void {
  for (const listener of listeners) listener()
}

/** Re-read after a dismiss in this tab, or a storage change in another tab. */
export function subscribeNoticeDismiss(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange)
  if (typeof window === 'undefined') {
    return () => {
      listeners.delete(onStoreChange)
    }
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === NOTICE_DISMISS_STORAGE_KEY) onStoreChange()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(onStoreChange)
    window.removeEventListener('storage', onStorage)
  }
}

export type NoticeDismissStore = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** Identity of one notice. A different title or message shows the bar again. */
export function noticeDismissToken(title: string, message: string): string {
  return `${title}\n${message}`
}

/** True when this exact notice was dismissed. Blocked storage counts as not dismissed. */
export function readNoticeDismissed(storage: NoticeDismissStore, token: string): boolean {
  try {
    return storage.getItem(NOTICE_DISMISS_STORAGE_KEY) === token
  } catch {
    return false
  }
}

/** Persist dismiss. Returns false when storage refuses the write. */
export function writeNoticeDismissed(storage: NoticeDismissStore, token: string): boolean {
  try {
    storage.setItem(NOTICE_DISMISS_STORAGE_KEY, token)
    emitNoticeDismiss()
    return true
  } catch {
    return false
  }
}
