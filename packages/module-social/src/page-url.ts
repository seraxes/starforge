/**
 * product:social page URL law for `/feed/p/[segment]`.
 *
 * 1. Id-shaped segment → page by id only (never fall through to handles).
 *    Draft → 404 unless owner or Social staff.
 * 2. Active handle (kind=page).
 * 3. Retired handle → 301 to current active handle or `/feed/p/<id>`; gone → 404.
 */

import { isPageIdShape } from './handles'
import { pageHref } from './pages'

export type PageUrlPageLookup = {
  id: string
  status: string
  ownerUserId: string
  slug: string
}

export type PageUrlHandleLookup = {
  kind: 'page' | 'group'
  entityId: string
  handle: string
  status: 'pending' | 'active' | 'retired' | 'rejected'
}

export type PageUrlResolveResult =
  | {
      kind: 'page'
      page: PageUrlPageLookup
      via: 'id' | 'active_handle'
    }
  | {
      kind: 'redirect'
      to: string
      status: 301
    }
  | { kind: 'not_found' }

export type ResolvePageUrlContext = {
  findPageById: (id: string) => PageUrlPageLookup | null
  findPageHandle: (handle: string) => PageUrlHandleLookup | null
  /** Current public handle for the page, if any. */
  findActivePageHandle: (entityId: string) => string | null
  /** Owner or Social staff (`admin.social` edit / app admin). */
  viewerMayOpenDraft: (page: PageUrlPageLookup) => boolean
}

/**
 * Resolve a `/feed/p/[segment]` path segment. Pure — callers inject lookups.
 */
export function resolvePageUrlSegment(
  segment: string,
  ctx: ResolvePageUrlContext,
): PageUrlResolveResult {
  const raw = segment.trim()
  if (!raw) return { kind: 'not_found' }

  const decoded = safeDecode(raw)
  const key = decoded.trim()
  if (!key) return { kind: 'not_found' }

  if (isPageIdShape(key)) {
    const page = ctx.findPageById(key)
    if (!page) return { kind: 'not_found' }
    if (page.status === 'draft') {
      if (!ctx.viewerMayOpenDraft(page)) return { kind: 'not_found' }
      return { kind: 'page', page, via: 'id' }
    }
    if (page.status !== 'active') return { kind: 'not_found' }
    return { kind: 'page', page, via: 'id' }
  }

  const handleKey = key.toLowerCase()
  const hold = ctx.findPageHandle(handleKey)
  if (!hold || hold.kind !== 'page') return { kind: 'not_found' }

  if (hold.status === 'active') {
    const page = ctx.findPageById(hold.entityId)
    if (!page || page.status !== 'active') return { kind: 'not_found' }
    return { kind: 'page', page, via: 'active_handle' }
  }

  if (hold.status === 'retired') {
    const page = ctx.findPageById(hold.entityId)
    if (!page || page.status !== 'active') return { kind: 'not_found' }
    const current = ctx.findActivePageHandle(page.id)?.trim().toLowerCase() || null
    if (current && current !== handleKey) {
      return { kind: 'redirect', to: pageHref(current), status: 301 }
    }
    return { kind: 'redirect', to: pageHref(page.id), status: 301 }
  }

  // pending / rejected are not public URLs
  return { kind: 'not_found' }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
