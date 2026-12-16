/**
 * Wizard values survive a URL step change. `router.replace` remounts the page
 * and drops the category before a draft exists. Session storage is the copy
 * the next mount reads. The URL itself is updated with history.replaceState.
 */

const PREFIX = 'sf-social-page-wizard:'

const FILLED_STRING_KEYS = [
  'categoryId',
  'name',
  'description',
  'avatarMediaId',
  'coverMediaId',
] as const

const FRAME_KEYS = ['avatarFrame', 'coverFrame'] as const

export type WizardSessionStorage = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

export function wizardSessionKey(draftId: string | null | undefined): string {
  const id = (draftId ?? '').trim()
  return `${PREFIX}${id || 'new'}`
}

/** Keep a stored field only when it has a value. Empty stored text does not wipe the base. */
export function overlayFilledWizardValues<T extends Record<string, unknown>>(
  base: T,
  stored: Partial<T> | null | undefined,
): T {
  if (!stored) return base
  // Write through a plain record. Assigning `next[key]` on generic `T` is a
  // type error (TS2862) and fails the Core Update build.
  const next: Record<string, unknown> = { ...base }
  for (const key of FILLED_STRING_KEYS) {
    const value = stored[key]
    if (typeof value === 'string' && value.trim()) {
      next[key] = value
    }
  }
  for (const key of FRAME_KEYS) {
    const value = stored[key]
    if (value && typeof value === 'object') {
      next[key] = value
    }
  }
  return next as T
}

export function readWizardSession<T extends Record<string, unknown>>(
  storage: WizardSessionStorage | null | undefined,
  draftId: string | null | undefined,
): Partial<T> | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(wizardSessionKey(draftId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { values?: Partial<T> }
    if (!parsed || typeof parsed !== 'object' || !parsed.values) return null
    return parsed.values
  } catch {
    return null
  }
}

export function writeWizardSession<T extends Record<string, unknown>>(
  storage: WizardSessionStorage | null | undefined,
  draftId: string | null | undefined,
  values: T,
): void {
  if (!storage) return
  try {
    storage.setItem(wizardSessionKey(draftId), JSON.stringify({ values }))
    const id = (draftId ?? '').trim()
    if (id) storage.removeItem(wizardSessionKey(null))
  } catch {
    // Private mode and quota failures leave the in-memory wizard alone.
  }
}

export function clearWizardSession(
  storage: WizardSessionStorage | null | undefined,
  draftId: string | null | undefined,
): void {
  if (!storage) return
  try {
    storage.removeItem(wizardSessionKey(draftId))
    storage.removeItem(wizardSessionKey(null))
  } catch {
    // Ignore.
  }
}

export function browserWizardStorage(): WizardSessionStorage | null {
  if (typeof sessionStorage === 'undefined') return null
  return sessionStorage
}
