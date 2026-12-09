import type { NavItem } from '@/core/settings/defaults'

import type { AccessViewer } from './types'

/**
 * Pure nav / module visibility helpers (no session / next/headers).
 * Safe to import from shared code; viewer is passed in by the caller.
 */

/** Platform Better Auth role `admin` — not a Users → Groups row. */
export const ROLE_ADMIN_ACCESS_TAG = 'role:admin' as const

/**
 * Built-in group for people who are not signed in.
 * The row never has members. `group:visitors` matches only a signed-out viewer.
 */
export const VISITORS_GROUP_ID = 'visitors' as const

export function isVisitorsGroup(groupId: string | null | undefined): boolean {
  return (groupId ?? '').trim() === VISITORS_GROUP_ID
}

/** Normalize one access tag token. */
export function normalizeAccessTag(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const v = raw.trim()
  if (!v) return null
  if (v === 'public' || v === 'registered') return v
  if (v === 'guest') return `group:${VISITORS_GROUP_ID}`
  // Platform staff roles (Better Auth), not a group id. Developer counts as admin tag.
  if (
    v === ROLE_ADMIN_ACCESS_TAG ||
    v === 'admin' ||
    v === 'role:admin' ||
    v === 'developer' ||
    v === 'role:developer'
  ) {
    return ROLE_ADMIN_ACCESS_TAG
  }
  if (v.startsWith('role:')) {
    const role = v.slice('role:'.length).trim().toLowerCase()
    return role === 'admin' || role === 'developer' ? ROLE_ADMIN_ACCESS_TAG : null
  }
  if (v.startsWith('group:')) {
    const id = v.slice('group:'.length).trim()
    return id ? `group:${id}` : null
  }
  if (/^[a-zA-Z0-9_-]+$/.test(v)) return `group:${v}`
  return null
}

/** True when a tag is enough for an Admin nav link (role or group). */
export function isAdminNavRestrictTag(tag: string): boolean {
  return tag === ROLE_ADMIN_ACCESS_TAG || tag.startsWith('group:')
}

/**
 * Collect access tags from `accessTags` and/or legacy single `accessLevel`.
 * Empty / missing → `['public']`.
 */
export function normalizeAccessTags(raw: {
  accessTags?: unknown
  accessLevel?: unknown
}): string[] {
  const out: string[] = []
  const seen = new Set<string>()

  const push = (tag: string | null) => {
    if (!tag || seen.has(tag)) return
    seen.add(tag)
    out.push(tag)
  }

  if (Array.isArray(raw.accessTags)) {
    for (const entry of raw.accessTags) push(normalizeAccessTag(entry))
  } else if (typeof raw.accessTags === 'string' && raw.accessTags.trim()) {
    // JSON array or comma/pipe-separated
    const s = raw.accessTags.trim()
    if (s.startsWith('[')) {
      try {
        const parsed = JSON.parse(s) as unknown
        if (Array.isArray(parsed)) {
          for (const entry of parsed) push(normalizeAccessTag(entry))
        }
      } catch {
        /* fall through */
      }
    }
    if (out.length === 0) {
      for (const part of s.split(/[,|]/)) push(normalizeAccessTag(part))
    }
  }

  if (out.length === 0) {
    push(normalizeAccessTag(raw.accessLevel) ?? 'public')
  }

  return out.length > 0 ? out : ['public']
}

/** True when a single tag matches the viewer (no admin bypass). */
export function tagMatchesViewer(tag: string, viewer: AccessViewer): boolean {
  const raw = (tag || 'public').trim() || 'public'
  if (raw === 'public') return true
  if (raw === 'guest') return !viewer.isRegistered
  if (raw === 'registered') return viewer.isRegistered
  if (raw === ROLE_ADMIN_ACCESS_TAG) return viewer.isAppAdmin
  if (raw.startsWith('group:')) {
    const groupId = raw.slice('group:'.length).trim()
    if (!groupId) return true
    if (groupId === VISITORS_GROUP_ID) return !viewer.isRegistered
    return viewer.groupIds.includes(groupId)
  }
  return true
}

/**
 * Whether access tags are visible to the viewer (OR / any-match).
 * - empty / only missing → treat as public
 * - app admins always see
 * - visible if **any** tag matches
 */
export function canSeeNavAccessTags(
  tags: string[] | null | undefined,
  viewer: AccessViewer,
): boolean {
  if (viewer.isAppAdmin) return true
  const list = tags && tags.length > 0 ? tags : ['public']
  return list.some((tag) => tagMatchesViewer(tag, viewer))
}

/**
 * @deprecated Prefer `canSeeNavAccessTags` (multi-tag OR). Kept for layout slot single field.
 */
export function canSeeNavAccessLevel(
  accessLevel: string | null | undefined,
  viewer: AccessViewer,
): boolean {
  return canSeeNavAccessTags(normalizeAccessTags({ accessLevel }), viewer)
}

export function filterNavItemsForViewer<T extends NavItem>(
  items: T[],
  viewer: AccessViewer,
): T[] {
  const out: T[] = []
  for (const item of items) {
    const tags =
      item.accessTags && item.accessTags.length > 0
        ? item.accessTags
        : normalizeAccessTags({ accessLevel: item.accessLevel })
    if (!canSeeNavAccessTags(tags, viewer)) continue

    const nested = item.children
    if (Array.isArray(nested) && nested.length > 0) {
      const children = filterNavItemsForViewer(nested, viewer)
      out.push(
        (children.length > 0
          ? { ...item, children }
          : (() => {
              const { children: _drop, ...rest } = item
              void _drop
              return rest
            })()) as T,
      )
      continue
    }
    out.push(item)
  }
  return out
}

/** Toggle one access tag in a multi-select set. Empty → `['public']`. */
export function toggleAccessTag(tags: string[], tag: string, on: boolean): string[] {
  const next = new Set(tags)
  if (on) next.add(tag)
  else next.delete(tag)
  const list = [...next].map((t) => normalizeAccessTag(t)).filter((t): t is string => Boolean(t))
  const unique = [...new Set(list)]
  return unique.length > 0 ? unique : ['public']
}

/**
 * Compact tags for JSON storage: omit when public-only (empty = public on read).
 * Keeps multi-tag lists (including explicit `public` + groups).
 */
export function accessTagsForStorage(raw: {
  accessTags?: unknown
  accessLevel?: unknown
}): string[] | undefined {
  const list = normalizeAccessTags(raw)
  if (list.length === 1 && list[0] === 'public') return undefined
  return list
}

/** Resolve view tags from `accessTags` and/or legacy `accessLevel`. */
export function resolveAccessTags(raw: {
  accessTags?: unknown
  accessLevel?: unknown
}): string[] {
  return normalizeAccessTags(raw)
}
