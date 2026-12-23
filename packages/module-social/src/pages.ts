/**
 * product:social pages — directory, admins, likes, page wall posts.
 *
 * Page posts are visible to likers and page admins (canViewPost). Creating a
 * page seeds the owner as admin. Likes are unique per (userId, pageId); a
 * second like updates that row. Adding an admin calls canInteract (block /
 * hidden / banned) — it does not re-derive the block rule.
 */

import { canInteract, isSocialBanned, type CanInteractContext } from './interact'
import {
  PAGE_PUBLISH_WINDOW_MS,
  countRecentPagePublishEvents,
  type PagePublishEventRecord,
  type SocialHandleRecord,
} from './handles'
import {
  EMPTY_PAGE_CONTACT,
  decidePageContact,
  pageNameTaken,
  pageNamesMatch,
} from './page-contact'
import {
  isPageCategoryTab,
  resolvePageCategory,
  type PageCategoryTab,
} from './page-categories'
import {
  createPostRecord,
  type CreatePostInput,
  type PostMutationResult,
  type PostRecord,
} from './posts'

export type PageStatus = 'draft' | 'active'

export type PageRecord = {
  id: string
  name: string
  slug: string
  description: string
  email: string
  telephone: string
  website: string
  whatsapp: string
  tiktok: string
  instagram: string
  coverMediaId: string | null
  avatarMediaId: string | null
  ownerUserId: string
  sitePageId: string | null
  status: PageStatus
  categoryId: string | null
  discoveryExempt: boolean
  publishedAt: Date | null
  handleChangedAt: Date | null
  verifiedAt: Date | null
  extensions: Record<string, unknown>
  createdAt: Date
  updatedAt: Date
}

/** Active pages are open. A draft opens for the owner or Social staff. */
export function pageVisibleToViewer(
  page: Pick<PageRecord, 'status' | 'ownerUserId'> | null | undefined,
  viewerUserId: string | null | undefined,
  staffOverride = false,
): boolean {
  if (!page) return false
  if (page.status === 'active') return true
  if (staffOverride) return true
  const viewer = viewerUserId?.trim() || ''
  return Boolean(viewer) && page.ownerUserId === viewer
}

export type PageAdminRecord = {
  id: string
  pageId: string
  userId: string
  addedByUserId: string | null
  createdAt: Date
  updatedAt: Date
}

export type PageLikeRecord = {
  id: string
  pageId: string
  userId: string
  createdAt: Date
  updatedAt: Date
}

export type PageRefuseReason =
  | 'invalid'
  | 'not_found'
  | 'slug_taken'
  | 'not_admin'
  | 'already_admin'
  | 'already_liked'
  | 'not_liked'
  | 'blocked'
  | 'banned'
  | 'cannot_interact'
  | 'self'
  | 'not_owner'
  | 'not_allowed'
  /** Pack allowPages / allowPageLikes is off, or creator role refuses. */
  | 'disabled'
  /** Draft create requires a verified email. */
  | 'email_unverified'
  /** Stored drafts per user is at the pack cap. */
  | 'draft_cap'
  /** Rolling 7-day publish ledger is at the pack cap. */
  | 'publish_cap'
  /** Publish needs a known platform category. */
  | 'unknown_category'
  /** Update / delete / first publish require status draft. */
  | 'not_draft'
  /** Publish or draft rename needs a non-empty name. */
  | 'name_required'
  /** Another draft or live page already uses this name (trim, ignore case). */
  | 'name_taken'
  /** Publish of a new page needs a contact email. */
  | 'email_required'
  | 'invalid_email'
  | 'invalid_telephone'
  | 'invalid_website'
  | 'invalid_whatsapp'
  | 'invalid_tiktok'
  | 'invalid_instagram'

export type PageMutationResult =
  | { ok: true; page: PageRecord }
  | { ok: false; reason: PageRefuseReason }

export type PageAdminMutationResult =
  | { ok: true; admin: PageAdminRecord }
  | { ok: false; reason: PageRefuseReason }

export type PageLikeMutationResult =
  | { ok: true; like: PageLikeRecord }
  | { ok: false; reason: PageRefuseReason }

export type CreatePageInput = {
  name: string
  slug?: string
  description?: string
  coverMediaId?: string | null
  ownerUserId: string
  sitePageId?: string | null
  extensions?: Record<string, unknown>
}

export type CreatePageDraftInput = {
  ownerUserId: string
  name?: string
  description?: string
  categoryId?: string | null
  avatarMediaId?: string | null
  coverMediaId?: string | null
  email?: string
  telephone?: string
  website?: string
  whatsapp?: string
  tiktok?: string
  instagram?: string
  extensions?: Record<string, unknown>
}

export type UpdatePageDraftInput = {
  pageId: string
  actorUserId: string
  categoryId?: string | null
  name?: string
  description?: string
  avatarMediaId?: string | null
  coverMediaId?: string | null
  email?: string
  telephone?: string
  website?: string
  whatsapp?: string
  tiktok?: string
  instagram?: string
}

/** Owner / admin / staff update fields on a live (or draft) page. */
export type UpdatePageSettingsInput = {
  pageId: string
  actorUserId: string
  name?: string
  description?: string
  avatarMediaId?: string | null
  avatarFrame?: { x: number; y: number; zoom: number } | null
  email?: string
  telephone?: string
  website?: string
  whatsapp?: string
  tiktok?: string
  instagram?: string
}

/**
 * Staff admin editor fields (slice 7). Broader than member page settings —
 * includes category, cover, and optional sitePageId.
 */
export type AdminUpdatePageInput = {
  pageId: string
  actorUserId: string
  name?: string
  description?: string
  categoryId?: string | null
  avatarMediaId?: string | null
  avatarFrame?: { x: number; y: number; zoom: number } | null
  coverMediaId?: string | null
  coverFrame?: { x: number; y: number; zoom: number } | null
  sitePageId?: string | null
  email?: string
  telephone?: string
  website?: string
  whatsapp?: string
  tiktok?: string
  instagram?: string
}

export type PublishPageInput = {
  pageId: string
  actorUserId: string
}

export type PagePublishMutationResult =
  | {
      ok: true
      page: PageRecord
      /** Present when this call inserted a ledger row. */
      publishEvent?: PagePublishEventRecord
      /** True when the page was already active (idempotent). */
      alreadyPublished?: boolean
    }
  | { ok: false; reason: PageRefuseReason }

export type AddPageAdminInput = {
  pageId: string
  actorUserId: string
  targetUserId: string
  interact: CanInteractContext
}

export type LikePageInput = {
  pageId: string
  userId: string
  /** Optional — when liking is gated against the page owner. */
  interact?: CanInteractContext
  ownerUserId?: string
}

export type CreatePageWallPostInput = CreatePostInput & {
  pageId: string
}

/** Permalink / directory path for a page. */
export function pageHref(slug: string): string {
  return `/feed/p/${encodeURIComponent(slug.trim())}`
}

/** Normalize a display name into a URL slug. */
export function slugifyPageLabel(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

export function isPageAdminRow(
  row: PageAdminRecord | null | undefined,
): boolean {
  return Boolean(row?.pageId && row?.userId)
}

export function decideCreatePage(
  input: CreatePageInput,
  opts?: {
    now?: Date
    newId?: () => string
    slugTaken?: boolean
    ownerBannedAt?: Date | null
    /** Pack allowPages. Default true. */
    allowPages?: boolean
    /** Creator role gate. Default true. */
    canCreate?: boolean
    /**
     * When true, new pages stay unverified until staff sets verifiedAt.
     * When false, create stamps verifiedAt.
     */
    pagesNeedApproval?: boolean
  },
):
  | { ok: true; page: PageRecord; ownerAdmin: PageAdminRecord }
  | { ok: false; reason: PageRefuseReason } {
  const ownerUserId = input.ownerUserId.trim()
  const name = input.name.trim()
  if (!ownerUserId || !name) return { ok: false, reason: 'invalid' }
  if (opts?.allowPages === false) return { ok: false, reason: 'disabled' }
  if (opts?.canCreate === false) return { ok: false, reason: 'not_allowed' }
  if (isSocialBanned(opts?.ownerBannedAt ?? null)) {
    return { ok: false, reason: 'banned' }
  }

  const slug = (input.slug?.trim() || slugifyPageLabel(name)).trim()
  if (!slug) return { ok: false, reason: 'invalid' }
  if (opts?.slugTaken) return { ok: false, reason: 'slug_taken' }

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const pageId = newId()
  const page: PageRecord = {
    id: pageId,
    name,
    slug,
    description: (input.description ?? '').trim(),
    ...EMPTY_PAGE_CONTACT,
    coverMediaId: input.coverMediaId?.trim() || null,
    avatarMediaId: null,
    ownerUserId,
    sitePageId: input.sitePageId?.trim() || null,
    // Pre-wizard create stays public; draft create lands in a later slice.
    status: 'active',
    categoryId: null,
    discoveryExempt: false,
    publishedAt: now,
    handleChangedAt: null,
    // Stamp verified when pack says approval is not required; otherwise leave null.
    verifiedAt: opts?.pagesNeedApproval === false ? now : null,
    extensions: input.extensions ?? {},
    createdAt: now,
    updatedAt: now,
  }
  const ownerAdmin: PageAdminRecord = {
    id: newId(),
    pageId,
    userId: ownerUserId,
    addedByUserId: null,
    createdAt: now,
    updatedAt: now,
  }
  return { ok: true, page, ownerAdmin }
}

/**
 * Member draft create (wizard). Caps apply even for staff. pagesNeedApproval only
 * stamps verifiedAt — it does not block create.
 */
export function decideCreatePageDraft(
  input: CreatePageDraftInput,
  opts?: {
    now?: Date
    newId?: () => string
    emailVerified?: boolean
    ownerBannedAt?: Date | null
    allowPages?: boolean
    canCreate?: boolean
    pagesNeedApproval?: boolean
    draftCount?: number
    pageDraftsPerUser?: number
    /** Application uniqueness — another draft or live page already has this name. */
    nameTaken?: boolean
  },
):
  | { ok: true; page: PageRecord; ownerAdmin: PageAdminRecord }
  | { ok: false; reason: PageRefuseReason } {
  const ownerUserId = input.ownerUserId.trim()
  if (!ownerUserId) return { ok: false, reason: 'invalid' }
  if (opts?.emailVerified !== true) return { ok: false, reason: 'email_unverified' }
  if (opts?.allowPages === false) return { ok: false, reason: 'disabled' }
  if (opts?.canCreate === false) return { ok: false, reason: 'not_allowed' }
  if (isSocialBanned(opts?.ownerBannedAt ?? null)) {
    return { ok: false, reason: 'banned' }
  }

  const draftCap = opts?.pageDraftsPerUser
  const draftCount = opts?.draftCount ?? 0
  if (
    typeof draftCap === 'number' &&
    Number.isInteger(draftCap) &&
    draftCap >= 0 &&
    draftCount >= draftCap
  ) {
    return { ok: false, reason: 'draft_cap' }
  }

  const categoryRaw = input.categoryId?.trim() || ''
  let categoryId: string | null = null
  if (categoryRaw) {
    const resolved = resolvePageCategory(categoryRaw)
    if (!resolved.ok) return { ok: false, reason: 'unknown_category' }
    categoryId = resolved.category.id
  }

  const name = (input.name ?? '').trim()
  if (name && opts?.nameTaken) return { ok: false, reason: 'name_taken' }

  const contact = decidePageContact({
    email: input.email,
    telephone: input.telephone,
    website: input.website,
    whatsapp: input.whatsapp,
    tiktok: input.tiktok,
    instagram: input.instagram,
  })
  if (!contact.ok) return contact

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const pageId = newId()
  const page: PageRecord = {
    id: pageId,
    name,
    slug: pageId,
    description: (input.description ?? '').trim(),
    ...contact.contact,
    coverMediaId: input.coverMediaId?.trim() || null,
    avatarMediaId: input.avatarMediaId?.trim() || null,
    ownerUserId,
    sitePageId: null,
    status: 'draft',
    categoryId,
    discoveryExempt: false,
    publishedAt: null,
    handleChangedAt: null,
    verifiedAt: opts?.pagesNeedApproval === false ? now : null,
    extensions: input.extensions ?? {},
    createdAt: now,
    updatedAt: now,
  }
  const ownerAdmin: PageAdminRecord = {
    id: newId(),
    pageId,
    userId: ownerUserId,
    addedByUserId: null,
    createdAt: now,
    updatedAt: now,
  }
  return { ok: true, page, ownerAdmin }
}

/**
 * Owner or Social staff update a draft (category / name / description / contact /
 * avatar / cover). A save that keeps this row’s current name is allowed even
 * when that name is duplicated. A rename to a taken name is refused.
 */
export function decideUpdatePageDraft(
  page: PageRecord | null,
  input: UpdatePageDraftInput,
  opts?: { now?: Date; staffOverride?: boolean; nameTaken?: boolean },
): PageMutationResult {
  if (!page) return { ok: false, reason: 'not_found' }
  if (page.status !== 'draft') return { ok: false, reason: 'not_draft' }
  const actor = input.actorUserId.trim()
  if (!actor || page.id.trim() !== input.pageId.trim()) {
    return { ok: false, reason: 'invalid' }
  }
  if (!opts?.staffOverride && page.ownerUserId !== actor) {
    return { ok: false, reason: 'not_owner' }
  }

  let categoryId = page.categoryId
  if (input.categoryId !== undefined) {
    const raw = input.categoryId?.trim() || ''
    if (!raw) {
      categoryId = null
    } else {
      const resolved = resolvePageCategory(raw)
      if (!resolved.ok) return { ok: false, reason: 'unknown_category' }
      categoryId = resolved.category.id
    }
  }

  let name = page.name
  if (input.name !== undefined) {
    name = input.name.trim()
    if (!name) return { ok: false, reason: 'name_required' }
    if (!pageNamesMatch(name, page.name) && opts?.nameTaken) {
      return { ok: false, reason: 'name_taken' }
    }
  }

  const contact = decidePageContact(
    {
      email: input.email,
      telephone: input.telephone,
      website: input.website,
      whatsapp: input.whatsapp,
      tiktok: input.tiktok,
      instagram: input.instagram,
    },
    { current: page },
  )
  if (!contact.ok) return contact

  const now = opts?.now ?? new Date()
  return {
    ok: true,
    page: {
      ...page,
      categoryId,
      name,
      description:
        input.description !== undefined ? input.description.trim() : page.description,
      ...contact.contact,
      avatarMediaId:
        input.avatarMediaId !== undefined
          ? input.avatarMediaId?.trim() || null
          : page.avatarMediaId,
      coverMediaId:
        input.coverMediaId !== undefined
          ? input.coverMediaId?.trim() || null
          : page.coverMediaId,
      updatedAt: now,
    },
  }
}

/** Owner (or staff) may delete a draft. Active pages refuse. */
export function decideDeletePageDraft(
  page: PageRecord | null,
  actorUserId: string,
  opts?: { staffOverride?: boolean },
):
  | { ok: true; page: PageRecord }
  | { ok: false; reason: PageRefuseReason } {
  if (!page) return { ok: false, reason: 'not_found' }
  if (page.status !== 'draft') return { ok: false, reason: 'not_draft' }
  const actor = actorUserId.trim()
  if (!actor) return { ok: false, reason: 'invalid' }
  if (!opts?.staffOverride && page.ownerUserId !== actor) {
    return { ok: false, reason: 'not_owner' }
  }
  return { ok: true, page }
}

export type DecideDeletePageResult =
  | {
      ok: true
      page: PageRecord
      /** Draft: drop pending/rejected. Active: retire active; drop pending/rejected. */
      mode: 'draft' | 'active'
    }
  | { ok: false; reason: PageRefuseReason }

/**
 * Delete a page (slice 7 for active; draft path matches slice 3).
 * Owner or staff. Active: retire the active handle, leave retired rows, keep the ledger.
 * Draft: drop pending/rejected holds (never public).
 */
export function decideDeletePage(
  page: PageRecord | null,
  actorUserId: string,
  opts?: { staffOverride?: boolean },
): DecideDeletePageResult {
  if (!page) return { ok: false, reason: 'not_found' }
  const actor = actorUserId.trim()
  if (!actor) return { ok: false, reason: 'invalid' }

  if (page.status === 'draft') {
    if (!opts?.staffOverride && page.ownerUserId !== actor) {
      return { ok: false, reason: 'not_owner' }
    }
    return { ok: true, page, mode: 'draft' }
  }

  if (page.status !== 'active') return { ok: false, reason: 'invalid' }
  if (!opts?.staffOverride && page.ownerUserId !== actor) {
    return { ok: false, reason: 'not_owner' }
  }
  return { ok: true, page, mode: 'active' }
}

/**
 * Publish a draft. Caps apply even for staff. Already-active is idempotent
 * (same page, no second ledger row). pagesNeedApproval only affects verifiedAt
 * at create — not publish.
 */
export function decidePublishPage(
  page: PageRecord | null,
  input: PublishPageInput,
  opts?: {
    now?: Date
    newId?: () => string
    staffOverride?: boolean
    recentPublishCount?: number
    pagePublishesPer7Days?: number
    /** Another draft or live page already uses this name. */
    nameTaken?: boolean
  },
): PagePublishMutationResult {
  if (!page) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  if (!actor || page.id.trim() !== input.pageId.trim()) {
    return { ok: false, reason: 'invalid' }
  }
  if (!opts?.staffOverride && page.ownerUserId !== actor) {
    return { ok: false, reason: 'not_owner' }
  }

  if (page.status === 'active') {
    return { ok: true, page, alreadyPublished: true }
  }
  if (page.status !== 'draft') return { ok: false, reason: 'not_draft' }

  const publishCap = opts?.pagePublishesPer7Days
  const recent = opts?.recentPublishCount ?? 0
  if (
    typeof publishCap === 'number' &&
    Number.isInteger(publishCap) &&
    publishCap >= 0 &&
    recent >= publishCap
  ) {
    return { ok: false, reason: 'publish_cap' }
  }

  const categoryRaw = page.categoryId?.trim() || ''
  const resolved = resolvePageCategory(categoryRaw)
  if (!resolved.ok) return { ok: false, reason: 'unknown_category' }

  if (!page.name.trim()) return { ok: false, reason: 'name_required' }
  if (opts?.nameTaken) return { ok: false, reason: 'name_taken' }

  const contact = decidePageContact(page, { requireEmail: true, current: page })
  if (!contact.ok) return contact

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const extensions = {
    ...(page.extensions ?? {}),
    tabs: [...resolved.category.defaultTabs],
  }
  const published: PageRecord = {
    ...page,
    status: 'active',
    publishedAt: now,
    extensions,
    updatedAt: now,
  }
  const publishEvent: PagePublishEventRecord = {
    id: newId(),
    userId: actor,
    pageId: page.id,
    publishedAt: now,
  }
  return { ok: true, page: published, publishEvent }
}

/** Staff verify / clear verifiedAt on a page (admin list). */
export function decideSetPageVerified(
  page: PageRecord | null,
  verified: boolean,
  opts?: { now?: Date },
): PageMutationResult {
  if (!page) return { ok: false, reason: 'not_found' }
  const now = opts?.now ?? new Date()
  return {
    ok: true,
    page: {
      ...page,
      verifiedAt: verified ? now : null,
      updatedAt: now,
    },
  }
}

/**
 * Owner / page admin / Social staff update name, description, contact, or
 * avatar on a published (or draft) page. Used by the setup checklist and page
 * settings. A blank email is allowed. A non-empty invalid email is refused.
 * A save that keeps this row’s current name is allowed even when that name is
 * duplicated. A rename to a taken name is refused.
 */
export function decideUpdatePageSettings(
  page: PageRecord | null,
  actorIsAdmin: boolean,
  input: UpdatePageSettingsInput,
  opts?: { now?: Date; staffOverride?: boolean; nameTaken?: boolean },
): PageMutationResult {
  if (!page) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  if (!actor || page.id.trim() !== input.pageId.trim()) {
    return { ok: false, reason: 'invalid' }
  }
  if (!opts?.staffOverride && !actorIsAdmin && page.ownerUserId !== actor) {
    return { ok: false, reason: 'not_admin' }
  }

  let name = page.name
  if (input.name !== undefined) {
    name = input.name.trim()
    if (!name) return { ok: false, reason: 'name_required' }
    if (!pageNamesMatch(name, page.name) && opts?.nameTaken) {
      return { ok: false, reason: 'name_taken' }
    }
  }

  const contact = decidePageContact(
    {
      email: input.email,
      telephone: input.telephone,
      website: input.website,
      whatsapp: input.whatsapp,
      tiktok: input.tiktok,
      instagram: input.instagram,
    },
    { current: page },
  )
  if (!contact.ok) return contact

  const now = opts?.now ?? new Date()
  const extensions = { ...(page.extensions ?? {}) }
  if (input.avatarMediaId !== undefined) {
    const avatarMediaId = input.avatarMediaId?.trim() || null
    if (avatarMediaId && input.avatarFrame) {
      extensions.avatarFrame = input.avatarFrame
    } else if (!avatarMediaId) {
      delete extensions.avatarFrame
    } else if (input.avatarFrame === null) {
      delete extensions.avatarFrame
    } else if (input.avatarFrame) {
      extensions.avatarFrame = input.avatarFrame
    }
  } else if (input.avatarFrame !== undefined) {
    if (input.avatarFrame && page.avatarMediaId) {
      extensions.avatarFrame = input.avatarFrame
    } else if (input.avatarFrame === null) {
      delete extensions.avatarFrame
    }
  }

  return {
    ok: true,
    page: {
      ...page,
      name,
      description:
        input.description !== undefined
          ? input.description.trim()
          : page.description,
      ...contact.contact,
      avatarMediaId:
        input.avatarMediaId !== undefined
          ? input.avatarMediaId?.trim() || null
          : page.avatarMediaId,
      extensions,
      updatedAt: now,
    },
  }
}

/**
 * Staff admin editor save (slice 7). App admin / admin.social edit only —
 * member paths use decideUpdatePageSettings / decideUpdatePageDraft instead.
 */
export function decideAdminUpdatePage(
  page: PageRecord | null,
  input: AdminUpdatePageInput,
  opts?: { now?: Date; staffOverride?: boolean; nameTaken?: boolean },
): PageMutationResult {
  if (!page) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  if (!actor || page.id.trim() !== input.pageId.trim()) {
    return { ok: false, reason: 'invalid' }
  }
  if (!opts?.staffOverride) return { ok: false, reason: 'not_admin' }

  let categoryId = page.categoryId
  if (input.categoryId !== undefined) {
    const raw = input.categoryId?.trim() || ''
    if (!raw) {
      categoryId = null
    } else {
      const resolved = resolvePageCategory(raw)
      if (!resolved.ok) return { ok: false, reason: 'unknown_category' }
      categoryId = resolved.category.id
    }
  }

  const now = opts?.now ?? new Date()
  const extensions = { ...(page.extensions ?? {}) }

  const nextAvatarMediaId =
    input.avatarMediaId !== undefined
      ? input.avatarMediaId?.trim() || null
      : page.avatarMediaId
  if (input.avatarMediaId !== undefined) {
    if (nextAvatarMediaId && input.avatarFrame) {
      extensions.avatarFrame = input.avatarFrame
    } else if (!nextAvatarMediaId) {
      delete extensions.avatarFrame
    } else if (input.avatarFrame === null) {
      delete extensions.avatarFrame
    } else if (input.avatarFrame) {
      extensions.avatarFrame = input.avatarFrame
    }
  } else if (input.avatarFrame !== undefined) {
    if (input.avatarFrame && nextAvatarMediaId) {
      extensions.avatarFrame = input.avatarFrame
    } else if (input.avatarFrame === null) {
      delete extensions.avatarFrame
    }
  }

  const nextCoverMediaId =
    input.coverMediaId !== undefined
      ? input.coverMediaId?.trim() || null
      : page.coverMediaId
  if (input.coverMediaId !== undefined) {
    if (nextCoverMediaId && input.coverFrame) {
      extensions.coverFrame = input.coverFrame
    } else if (!nextCoverMediaId) {
      delete extensions.coverFrame
    } else if (input.coverFrame === null) {
      delete extensions.coverFrame
    } else if (input.coverFrame) {
      extensions.coverFrame = input.coverFrame
    }
  } else if (input.coverFrame !== undefined) {
    if (input.coverFrame && nextCoverMediaId) {
      extensions.coverFrame = input.coverFrame
    } else if (input.coverFrame === null) {
      delete extensions.coverFrame
    }
  }

  let name = page.name
  if (input.name !== undefined) {
    name = input.name.trim()
    if (!name) return { ok: false, reason: 'name_required' }
    if (!pageNamesMatch(name, page.name) && opts?.nameTaken) {
      return { ok: false, reason: 'name_taken' }
    }
  }

  const contact = decidePageContact(
    {
      email: input.email,
      telephone: input.telephone,
      website: input.website,
      whatsapp: input.whatsapp,
      tiktok: input.tiktok,
      instagram: input.instagram,
    },
    { current: page },
  )
  if (!contact.ok) return contact

  return {
    ok: true,
    page: {
      ...page,
      name,
      description:
        input.description !== undefined
          ? input.description.trim()
          : page.description,
      ...contact.contact,
      categoryId,
      avatarMediaId: nextAvatarMediaId,
      coverMediaId: nextCoverMediaId,
      sitePageId:
        input.sitePageId !== undefined
          ? input.sitePageId?.trim() || null
          : page.sitePageId,
      extensions,
      updatedAt: now,
    },
  }
}

/**
 * Owner checklist targets. Avatar, description, and handle live on the About
 * tab — a bare hash on the wall URL never mounts those forms.
 */
export function pageSetupChecklistHrefs(pagePath: string): {
  settingsHref: string
  handleHref: string
} {
  const about = `${pagePath}?tab=about`
  return {
    settingsHref: `${about}#page-settings`,
    handleHref: `${about}#page-handle`,
  }
}

/** Setup checklist items for the owner after publish. Done items are omitted. */
export type PageSetupChecklistItem = 'avatar' | 'description' | 'handle'

export function pageSetupChecklistItems(page: {
  avatarMediaId: string | null | undefined
  description: string
  /** True when an active (or pending) handle exists for this page. */
  hasHandle: boolean
}): PageSetupChecklistItem[] {
  const items: PageSetupChecklistItem[] = []
  if (!page.avatarMediaId?.trim()) items.push('avatar')
  if (!page.description.trim()) items.push('description')
  if (!page.hasHandle) items.push('handle')
  return items
}

/**
 * Tabs snapshotted onto `extensions.tabs` at publish. Unknown / missing → full
 * set. Calendar still gated by Events separately.
 */
export function readPageShellTabs(
  extensions: Record<string, unknown> | null | undefined,
): PageCategoryTab[] {
  const raw = extensions?.tabs
  if (!Array.isArray(raw) || raw.length === 0) {
    return ['wall', 'members', 'about', 'calendar']
  }
  const out: PageCategoryTab[] = []
  const seen = new Set<string>()
  for (const entry of raw) {
    const tab = String(entry ?? '').trim()
    if (!isPageCategoryTab(tab) || seen.has(tab)) continue
    seen.add(tab)
    out.push(tab)
  }
  return out.length > 0 ? out : ['wall', 'members', 'about', 'calendar']
}

/**
 * Page owner / admin (or Social staff) set or clear the page cover.
 * Pan/zoom lives in `extensions.coverFrame`.
 */
export function decideSetPageCover(
  page: PageRecord | null,
  actorIsAdmin: boolean,
  input: {
    coverMediaId: string | null
    coverFrame?: { x: number; y: number; zoom: number } | null
  },
  opts?: { now?: Date; staffOverride?: boolean },
): PageMutationResult {
  if (!page) return { ok: false, reason: 'not_found' }
  if (!opts?.staffOverride && !actorIsAdmin) return { ok: false, reason: 'not_admin' }
  const now = opts?.now ?? new Date()
  const coverMediaId = input.coverMediaId?.trim() || null
  const extensions = { ...(page.extensions ?? {}) }
  if (coverMediaId && input.coverFrame) {
    extensions.coverFrame = input.coverFrame
  } else if (!coverMediaId) {
    delete extensions.coverFrame
  }
  return {
    ok: true,
    page: {
      ...page,
      coverMediaId,
      extensions,
      updatedAt: now,
    },
  }
}

/**
 * Owner / admin adds another admin. Calls canInteract — blocked / hidden / banned refuse.
 * Unique (pageId, userId): existing admin → already_admin (or updates updatedAt via upsert path).
 */
export function decideAddPageAdmin(
  page: PageRecord | null,
  actorAdmin: PageAdminRecord | null,
  current: PageAdminRecord | null,
  input: AddPageAdminInput,
  opts?: { now?: Date; newId?: () => string },
): PageAdminMutationResult {
  if (!page) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  const target = input.targetUserId.trim()
  if (!actor || !target) return { ok: false, reason: 'invalid' }
  if (actor === target) return { ok: false, reason: 'self' }
  if (page.id.trim() !== input.pageId.trim()) return { ok: false, reason: 'invalid' }
  if (!isPageAdminRow(actorAdmin) || actorAdmin!.userId !== actor) {
    return { ok: false, reason: 'not_admin' }
  }

  if (
    isSocialBanned(input.interact.actorBannedAt) ||
    isSocialBanned(input.interact.otherBannedAt)
  ) {
    return { ok: false, reason: 'banned' }
  }
  if (!canInteract(actor, target, input.interact)) {
    if (input.interact.isBlocked) return { ok: false, reason: 'blocked' }
    return { ok: false, reason: 'cannot_interact' }
  }

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())

  if (current && current.pageId === page.id && current.userId === target) {
    return { ok: false, reason: 'already_admin' }
  }

  return {
    ok: true,
    admin: {
      id: newId(),
      pageId: page.id,
      userId: target,
      addedByUserId: actor,
      createdAt: now,
      updatedAt: now,
    },
  }
}

/**
 * Like a page. Unique (userId, pageId): existing like updates that row’s updatedAt.
 * When interact + ownerUserId are provided, blocked / hidden / banned refuse.
 */
export function decideLikePage(
  page: PageRecord | null,
  current: PageLikeRecord | null,
  input: LikePageInput,
  opts?: {
    now?: Date
    newId?: () => string
    /** Pack allowPages. Default true. */
    allowPages?: boolean
    /** Pack allowPageLikes. Default true. */
    allowPageLikes?: boolean
  },
): PageLikeMutationResult {
  if (!page) return { ok: false, reason: 'not_found' }
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (page.id.trim() !== input.pageId.trim()) return { ok: false, reason: 'invalid' }
  if (opts?.allowPages === false || opts?.allowPageLikes === false) {
    return { ok: false, reason: 'disabled' }
  }

  if (input.interact && input.ownerUserId) {
    const owner = input.ownerUserId.trim()
    if (owner && owner !== userId) {
      if (
        isSocialBanned(input.interact.actorBannedAt) ||
        isSocialBanned(input.interact.otherBannedAt)
      ) {
        return { ok: false, reason: 'banned' }
      }
      if (!canInteract(userId, owner, input.interact)) {
        if (input.interact.isBlocked) return { ok: false, reason: 'blocked' }
        return { ok: false, reason: 'cannot_interact' }
      }
    }
  }

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())

  if (current && current.pageId === page.id && current.userId === userId) {
    return {
      ok: true,
      like: {
        ...current,
        updatedAt: now,
      },
    }
  }

  return {
    ok: true,
    like: {
      id: newId(),
      pageId: page.id,
      userId,
      createdAt: now,
      updatedAt: now,
    },
  }
}

export function decideUnlikePage(
  page: PageRecord | null,
  current: PageLikeRecord | null,
  userId: string,
):
  | { ok: true; removed: PageLikeRecord }
  | { ok: false; reason: PageRefuseReason } {
  if (!page) return { ok: false, reason: 'not_found' }
  const actor = userId.trim()
  if (!actor || !current || current.userId !== actor || current.pageId !== page.id) {
    return { ok: false, reason: 'not_liked' }
  }
  return { ok: true, removed: current }
}

/**
 * Wall post for a page. Author must be a page admin.
 * Visibility is pageId (likers + admins), not the audience picker.
 */
export function createPageWallPost(
  admin: PageAdminRecord | null,
  input: CreatePageWallPostInput,
  opts?: Parameters<typeof createPostRecord>[1],
): PostMutationResult {
  const pageId = input.pageId.trim()
  const author = input.authorUserId.trim()
  if (!pageId || !author) return { ok: false, reason: 'invalid' }
  if (!isPageAdminRow(admin) || admin!.userId !== author) {
    return { ok: false, reason: 'invalid' }
  }
  if (admin!.pageId !== pageId) return { ok: false, reason: 'invalid' }

  return createPostRecord(
    {
      ...input,
      authorUserId: author,
      audience: 'public',
      groupId: null,
      pageId,
    },
    opts,
  )
}

/** Build canViewPost.isPageLiker from a like row for this post’s pageId. */
export function isPageLikerForPost(
  postPageId: string | null | undefined,
  like: PageLikeRecord | null | undefined,
): boolean {
  const pageId = postPageId?.trim() || ''
  if (!pageId) return false
  if (!like) return false
  return like.pageId === pageId
}

/** Build canViewPost.isPageAdmin from an admin row for this post’s pageId. */
export function isPageAdminForPost(
  postPageId: string | null | undefined,
  admin: PageAdminRecord | null | undefined,
): boolean {
  const pageId = postPageId?.trim() || ''
  if (!pageId) return false
  if (!isPageAdminRow(admin)) return false
  return admin!.pageId === pageId
}

export type PageBag = {
  pages: Map<string, PageRecord>
  admins: Map<string, PageAdminRecord>
  likes: Map<string, PageLikeRecord>
  posts: Map<string, PostRecord>
  publishEvents: PagePublishEventRecord[]
  handles: SocialHandleRecord[]
}

function adminKey(pageId: string, userId: string): string {
  return `${pageId}\0${userId}`
}

function likeKey(pageId: string, userId: string): string {
  return `${pageId}\0${userId}`
}

/** In-memory pages for unit tests — same unique like / admin rules as the DB. */
export function createPageMemory(opts?: {
  newId?: () => string
  now?: () => Date
}): {
  bag: PageBag
  createPage: (
    input: CreatePageInput,
  ) =>
    | { ok: true; page: PageRecord; ownerAdmin: PageAdminRecord }
    | { ok: false; reason: PageRefuseReason }
  createDraft: (
    input: CreatePageDraftInput,
    extras?: Parameters<typeof decideCreatePageDraft>[1],
  ) =>
    | { ok: true; page: PageRecord; ownerAdmin: PageAdminRecord }
    | { ok: false; reason: PageRefuseReason }
  updateDraft: (
    input: UpdatePageDraftInput,
    extras?: { staffOverride?: boolean },
  ) => PageMutationResult
  updateSettings: (
    input: UpdatePageSettingsInput,
    extras?: { staffOverride?: boolean },
  ) => PageMutationResult
  adminUpdate: (
    input: AdminUpdatePageInput,
    extras?: { staffOverride?: boolean },
  ) => PageMutationResult
  deleteDraft: (
    pageId: string,
    actorUserId: string,
    extras?: { staffOverride?: boolean },
  ) =>
    | { ok: true; page: PageRecord }
    | { ok: false; reason: PageRefuseReason }
  publish: (
    input: PublishPageInput,
    extras?: { staffOverride?: boolean; pagePublishesPer7Days?: number },
  ) => PagePublishMutationResult
  listOwnDrafts: (ownerUserId: string) => PageRecord[]
  addAdmin: (input: AddPageAdminInput) => PageAdminMutationResult
  like: (input: LikePageInput) => PageLikeMutationResult
  unlike: (pageId: string, userId: string) =>
    | { ok: true; removed: PageLikeRecord }
    | { ok: false; reason: PageRefuseReason }
  getPage: (pageId: string) => PageRecord | null
  getAdmin: (pageId: string, userId: string) => PageAdminRecord | null
  getLike: (pageId: string, userId: string) => PageLikeRecord | null
  wallPost: (input: CreatePageWallPostInput) => PostMutationResult
  likedPageIds: (userId: string) => Set<string>
  adminPageIds: (userId: string) => Set<string>
} {
  const bag: PageBag = {
    pages: new Map(),
    admins: new Map(),
    likes: new Map(),
    posts: new Map(),
    publishEvents: [],
    handles: [],
  }
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const now = opts?.now ?? (() => new Date())

  function getAdmin(pageId: string, userId: string): PageAdminRecord | null {
    return bag.admins.get(adminKey(pageId.trim(), userId.trim())) ?? null
  }

  function getLike(pageId: string, userId: string): PageLikeRecord | null {
    return bag.likes.get(likeKey(pageId.trim(), userId.trim())) ?? null
  }

  function draftCountFor(ownerUserId: string): number {
    const id = ownerUserId.trim()
    let n = 0
    for (const page of bag.pages.values()) {
      if (page.ownerUserId === id && page.status === 'draft') n += 1
    }
    return n
  }

  return {
    bag,
    createPage: (input) => {
      const slug = (input.slug?.trim() || slugifyPageLabel(input.name)).trim()
      const slugTaken = [...bag.pages.values()].some((row) => row.slug === slug)
      const decision = decideCreatePage(input, {
        now: now(),
        newId,
        slugTaken,
      })
      if (!decision.ok) return decision
      bag.pages.set(decision.page.id, decision.page)
      bag.admins.set(
        adminKey(decision.ownerAdmin.pageId, decision.ownerAdmin.userId),
        decision.ownerAdmin,
      )
      return decision
    },
    createDraft: (input, extras) => {
      // Cap check + insert stay atomic: refuse leaves the bag untouched.
      const nameTaken = pageNameTaken(
        [...bag.pages.values()],
        input.name ?? '',
      )
      const decision = decideCreatePageDraft(input, {
        now: now(),
        newId,
        draftCount: draftCountFor(input.ownerUserId),
        emailVerified: true,
        allowPages: true,
        canCreate: true,
        ...extras,
        nameTaken: extras?.nameTaken ?? nameTaken,
      })
      if (!decision.ok) return decision
      bag.pages.set(decision.page.id, decision.page)
      bag.admins.set(
        adminKey(decision.ownerAdmin.pageId, decision.ownerAdmin.userId),
        decision.ownerAdmin,
      )
      return decision
    },
    updateDraft: (input, extras) => {
      const page = bag.pages.get(input.pageId.trim()) ?? null
      const nextName = input.name !== undefined ? input.name : (page?.name ?? '')
      const keepingOwn =
        page != null && input.name !== undefined
          ? pageNamesMatch(input.name, page.name)
          : true
      const nameTaken =
        input.name !== undefined && !keepingOwn
          ? pageNameTaken([...bag.pages.values()], nextName, input.pageId)
          : false
      const decision = decideUpdatePageDraft(page, input, {
        now: now(),
        staffOverride: extras?.staffOverride,
        nameTaken,
      })
      if (!decision.ok) return decision
      bag.pages.set(decision.page.id, decision.page)
      return decision
    },
    updateSettings: (input, extras) => {
      const page = bag.pages.get(input.pageId.trim()) ?? null
      const actorIsAdmin = isPageAdminRow(
        getAdmin(input.pageId, input.actorUserId),
      )
      const nextName = input.name !== undefined ? input.name : (page?.name ?? '')
      const keepingOwn =
        page != null &&
        (input.name === undefined || pageNamesMatch(input.name, page.name))
      const nameTaken =
        input.name !== undefined && !keepingOwn
          ? pageNameTaken([...bag.pages.values()], nextName, input.pageId)
          : false
      const decision = decideUpdatePageSettings(page, actorIsAdmin, input, {
        now: now(),
        staffOverride: extras?.staffOverride,
        nameTaken,
      })
      if (!decision.ok) return decision
      bag.pages.set(decision.page.id, decision.page)
      return decision
    },
    adminUpdate: (input, extras) => {
      const page = bag.pages.get(input.pageId.trim()) ?? null
      const nextName = input.name !== undefined ? input.name : (page?.name ?? '')
      const keepingOwn =
        page != null &&
        (input.name === undefined || pageNamesMatch(input.name, page.name))
      const nameTaken =
        input.name !== undefined && !keepingOwn
          ? pageNameTaken([...bag.pages.values()], nextName, input.pageId)
          : false
      const decision = decideAdminUpdatePage(page, input, {
        now: now(),
        staffOverride: extras?.staffOverride,
        nameTaken,
      })
      if (!decision.ok) return decision
      bag.pages.set(decision.page.id, decision.page)
      return decision
    },
    deleteDraft: (pageId, actorUserId, extras) => {
      const page = bag.pages.get(pageId.trim()) ?? null
      const decision = decideDeletePageDraft(page, actorUserId, extras)
      if (!decision.ok) return decision
      bag.pages.delete(decision.page.id)
      for (const key of [...bag.admins.keys()]) {
        if (key.startsWith(`${decision.page.id}\0`)) bag.admins.delete(key)
      }
      bag.handles = bag.handles.filter(
        (row) =>
          !(
            row.kind === 'page' &&
            row.entityId === decision.page.id &&
            (row.status === 'pending' || row.status === 'rejected')
          ),
      )
      return decision
    },
    publish: (input, extras) => {
      const page = bag.pages.get(input.pageId.trim()) ?? null
      const at = now()
      const decision = decidePublishPage(page, input, {
        now: at,
        newId,
        staffOverride: extras?.staffOverride,
        recentPublishCount: countRecentPagePublishEvents(
          bag.publishEvents,
          input.actorUserId,
          at,
          PAGE_PUBLISH_WINDOW_MS,
        ),
        pagePublishesPer7Days: extras?.pagePublishesPer7Days,
        nameTaken: page
          ? pageNameTaken([...bag.pages.values()], page.name, page.id)
          : false,
      })
      if (!decision.ok) return decision
      if (decision.alreadyPublished) return decision
      bag.pages.set(decision.page.id, decision.page)
      if (decision.publishEvent) {
        bag.publishEvents.push(decision.publishEvent)
      }
      return decision
    },
    listOwnDrafts: (ownerUserId) => {
      const id = ownerUserId.trim()
      return [...bag.pages.values()].filter(
        (page) => page.ownerUserId === id && page.status === 'draft',
      )
    },
    addAdmin: (input) => {
      const page = bag.pages.get(input.pageId.trim()) ?? null
      const actorAdmin = getAdmin(input.pageId, input.actorUserId)
      const current = getAdmin(input.pageId, input.targetUserId)
      const decision = decideAddPageAdmin(page, actorAdmin, current, input, {
        now: now(),
        newId,
      })
      if (!decision.ok) return decision
      bag.admins.set(
        adminKey(decision.admin.pageId, decision.admin.userId),
        decision.admin,
      )
      return decision
    },
    like: (input) => {
      const page = bag.pages.get(input.pageId.trim()) ?? null
      const current = getLike(input.pageId, input.userId)
      const decision = decideLikePage(page, current, input, {
        now: now(),
        newId,
      })
      if (!decision.ok) return decision
      bag.likes.set(likeKey(decision.like.pageId, decision.like.userId), decision.like)
      return decision
    },
    unlike: (pageId, userId) => {
      const page = bag.pages.get(pageId.trim()) ?? null
      const current = getLike(pageId, userId)
      const decision = decideUnlikePage(page, current, userId)
      if (!decision.ok) return decision
      bag.likes.delete(likeKey(decision.removed.pageId, decision.removed.userId))
      return decision
    },
    getPage: (pageId) => bag.pages.get(pageId.trim()) ?? null,
    getAdmin,
    getLike,
    wallPost: (input) => {
      const admin = getAdmin(input.pageId, input.authorUserId)
      const decision = createPageWallPost(admin, input, {
        now: now(),
        newId,
      })
      if (!decision.ok) return decision
      bag.posts.set(decision.post.id, decision.post)
      return decision
    },
    likedPageIds: (userId) => {
      const id = userId.trim()
      const out = new Set<string>()
      for (const like of bag.likes.values()) {
        if (like.userId === id) out.add(like.pageId)
      }
      return out
    },
    adminPageIds: (userId) => {
      const id = userId.trim()
      const out = new Set<string>()
      for (const admin of bag.admins.values()) {
        if (admin.userId === id) out.add(admin.pageId)
      }
      return out
    },
  }
}
