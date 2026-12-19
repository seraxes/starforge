/**
 * Wizard values survive a URL step change. `router.replace` remounts the page
 * and drops the category before a draft exists. Session storage is the copy
 * the next mount reads. The URL itself is updated with history.replaceState.
 */

import type { WizardKind } from './paths'

const PREFIX: Record<WizardKind, string> = {
  page: 'sf-social-page-wizard:',
  group: 'sf-social-group-wizard:',
}

const PAGE_FILLED_STRING_KEYS = [
  'categoryId',
  'name',
  'description',
  'email',
  'telephone',
  'website',
  'whatsapp',
  'tiktok',
  'instagram',
  'avatarMediaId',
  'coverMediaId',
] as const

const GROUP_FILLED_STRING_KEYS = [
  'categoryId',
  'name',
  'description',
  'coverMediaId',
  'visibility',
] as const

const PAGE_FRAME_KEYS = ['avatarFrame', 'coverFrame'] as const
const GROUP_FRAME_KEYS = ['coverFrame'] as const

export type WizardSessionStorage = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

export function wizardSessionKey(
  draftId: string | null | undefined,
  kind: WizardKind = 'page',
): string {
  const id = (draftId ?? '').trim()
  return `${PREFIX[kind]}${id || 'new'}`
}

function overlayKeys(kind: WizardKind): {
  strings: readonly string[]
  frames: readonly string[]
} {
  if (kind === 'group') {
    return { strings: GROUP_FILLED_STRING_KEYS, frames: GROUP_FRAME_KEYS }
  }
  return { strings: PAGE_FILLED_STRING_KEYS, frames: PAGE_FRAME_KEYS }
}

/** Keep a stored field only when it has a value. Empty stored text does not wipe the base. */
export function overlayFilledWizardValues<T extends Record<string, unknown>>(
  base: T,
  stored: Partial<T> | null | undefined,
  kind: WizardKind = 'page',
): T {
  if (!stored) return base
  // Write through a plain record. Assigning `next[key]` on generic `T` is a
  // type error (TS2862) and fails the Core Update build.
  const next: Record<string, unknown> = { ...base }
  const keys = overlayKeys(kind)
  for (const key of keys.strings) {
    const value = stored[key]
    if (typeof value === 'string' && value.trim()) {
      next[key] = value
    }
  }
  for (const key of keys.frames) {
    const value = stored[key]
    if (value && typeof value === 'object') {
      next[key] = value
    }
  }
  if (kind === 'group') {
    const ranks = stored.ranks
    if (Array.isArray(ranks) && ranks.length > 0) {
      next.ranks = ranks
    }
  }
  return next as T
}

export function readWizardSession<T extends Record<string, unknown>>(
  storage: WizardSessionStorage | null | undefined,
  draftId: string | null | undefined,
  kind: WizardKind = 'page',
): Partial<T> | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(wizardSessionKey(draftId, kind))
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
  kind: WizardKind = 'page',
): void {
  if (!storage) return
  try {
    storage.setItem(wizardSessionKey(draftId, kind), JSON.stringify({ values }))
    const id = (draftId ?? '').trim()
    if (id) storage.removeItem(wizardSessionKey(null, kind))
  } catch {
    // Private mode and quota failures leave the in-memory wizard alone.
  }
}

export function clearWizardSession(
  storage: WizardSessionStorage | null | undefined,
  draftId: string | null | undefined,
  kind: WizardKind = 'page',
): void {
  if (!storage) return
  try {
    storage.removeItem(wizardSessionKey(draftId, kind))
    storage.removeItem(wizardSessionKey(null, kind))
  } catch {
    // Ignore.
  }
}

export function browserWizardStorage(): WizardSessionStorage | null {
  if (typeof sessionStorage === 'undefined') return null
  return sessionStorage
}
