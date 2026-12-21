/**
 * product:media — member upload ledger helpers (server-only).
 *
 * Members (non-admins) may upload images through the shared Media pipeline, but
 * only ever attach / re-use images recorded against their own user id here.
 * Consumers (Profiles avatar/cover; later Marketplace / Social) call
 * `memberOwnsMedia` before storing a member-supplied `mediaId`.
 */

import 'server-only'

import { and, desc, eq, lt, notInArray } from 'drizzle-orm'

import { db } from '@/core/db'
import { getMediaAsset } from '@/core/media/document-store'
import {
  PRIVATE_MEMBER_MEDIA_CONTEXTS,
  isPrivateMemberMediaContext,
} from '@/core/media/privacy'
import { resolveMediaById, type ResolvedMedia } from '@/core/media/resolve'
import { isVideoMime } from '@/core/media/video-sniff'

import { sfMediaOwners } from './schema'

/** Default per-file ceiling for member uploads (5 MiB; Forms hard ceiling is 10 MiB). */
export const MEMBER_UPLOAD_MAX_BYTES = 5 * 1024 * 1024

/** Raster only — SVG is never accepted from members (stored XSS). */
export const MEMBER_UPLOAD_MIME = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
] as const

/** Uploads per member per hour (RateLimiter port). */
export const MEMBER_UPLOAD_HOURLY_LIMIT = 20

const CONTEXT_RE = /^[a-z0-9][a-z0-9-]{0,31}$/

/** Normalize a free upload-surface label (`profile-avatar`). Falls back to `general`. */
export function normalizeMemberMediaContext(raw: unknown): string {
  const value = String(raw ?? '').trim().toLowerCase()
  return CONTEXT_RE.test(value) ? value : 'general'
}

export function isMemberUploadMimeAllowed(mime: string): boolean {
  return (MEMBER_UPLOAD_MIME as readonly string[]).includes((mime || '').toLowerCase())
}

export async function recordMemberMedia(input: {
  userId: string
  mediaId: string
  context: string
}): Promise<void> {
  await db
    .insert(sfMediaOwners)
    .values({
      mediaId: input.mediaId,
      userId: input.userId,
      context: normalizeMemberMediaContext(input.context),
    })
    .onConflictDoNothing()
}

export type MemberMediaOwnerRow = {
  mediaId: string
  userId: string
  context: string
  createdAt: Date
}

/** Ledger row for this media id, or null when no member upload owns it. */
export async function findMediaOwnerByMediaId(
  mediaId: string,
): Promise<MemberMediaOwnerRow | null> {
  const mid = mediaId.trim()
  if (!mid) return null
  const [row] = await db
    .select({
      mediaId: sfMediaOwners.mediaId,
      userId: sfMediaOwners.userId,
      context: sfMediaOwners.context,
      createdAt: sfMediaOwners.createdAt,
    })
    .from(sfMediaOwners)
    .where(eq(sfMediaOwners.mediaId, mid))
    .limit(1)
  return row ?? null
}

/** Ledger row for this member’s upload, or null when they do not own it. */
export async function findMemberMediaOwner(
  userId: string,
  mediaId: string,
): Promise<MemberMediaOwnerRow | null> {
  const uid = userId.trim()
  const mid = mediaId.trim()
  if (!uid || !mid) return null
  const [row] = await db
    .select({
      mediaId: sfMediaOwners.mediaId,
      userId: sfMediaOwners.userId,
      context: sfMediaOwners.context,
      createdAt: sfMediaOwners.createdAt,
    })
    .from(sfMediaOwners)
    .where(and(eq(sfMediaOwners.userId, uid), eq(sfMediaOwners.mediaId, mid)))
    .limit(1)
  return row ?? null
}

/** Member-upload ledger rows for one context created before `olderThan`. */
export async function listMemberMediaOwnersByContext(
  context: string,
  olderThan: Date,
): Promise<MemberMediaOwnerRow[]> {
  const label = normalizeMemberMediaContext(context)
  const rows = await db
    .select({
      mediaId: sfMediaOwners.mediaId,
      userId: sfMediaOwners.userId,
      context: sfMediaOwners.context,
      createdAt: sfMediaOwners.createdAt,
    })
    .from(sfMediaOwners)
    .where(
      and(eq(sfMediaOwners.context, label), lt(sfMediaOwners.createdAt, olderThan)),
    )
  return rows
}

/** One member’s ledger rows, optionally for one context, newest first. */
export async function listMemberMediaOwnersForUser(
  userId: string,
  context?: string,
): Promise<MemberMediaOwnerRow[]> {
  const uid = userId.trim()
  if (!uid) return []
  const label = context ? normalizeMemberMediaContext(context) : ''
  return db
    .select({
      mediaId: sfMediaOwners.mediaId,
      userId: sfMediaOwners.userId,
      context: sfMediaOwners.context,
      createdAt: sfMediaOwners.createdAt,
    })
    .from(sfMediaOwners)
    .where(
      label
        ? and(eq(sfMediaOwners.userId, uid), eq(sfMediaOwners.context, label))
        : eq(sfMediaOwners.userId, uid),
    )
    .orderBy(desc(sfMediaOwners.createdAt))
}

/**
 * True when `mediaId` was uploaded by `userId` through the member path
 * and is not a private Chat file. Avatar, Social, Events, and organizer
 * binds use this. Chat bind uses `findMemberMediaOwner` and checks context.
 */
export async function memberOwnsMedia(
  userId: string,
  mediaId: string,
): Promise<boolean> {
  const owner = await findMemberMediaOwner(userId, mediaId)
  if (!owner) return false
  return !isPrivateMemberMediaContext(owner.context)
}

/** Rewrite one owner row’s context. Chat calls this after a successful bind. */
export async function setMemberMediaContext(
  mediaId: string,
  context: string,
): Promise<void> {
  const mid = mediaId.trim()
  const label = normalizeMemberMediaContext(context)
  if (!mid) return
  await db
    .update(sfMediaOwners)
    .set({ context: label })
    .where(eq(sfMediaOwners.mediaId, mid))
}

function isMemberLibraryMimeAllowed(mime: string, includeVideo: boolean): boolean {
  if (isMemberUploadMimeAllowed(mime)) return true
  if (!includeVideo) return false
  return isVideoMime((mime || '').toLowerCase())
}

/** A member's own uploads, newest first (resolved thumbnails). */

export async function listMemberMedia(
  userId: string,
  options?: { context?: string; limit?: number; includeVideo?: boolean },
): Promise<ResolvedMedia[]> {
  const uid = userId.trim()
  if (!uid) return []
  const limit = Math.min(Math.max(options?.limit ?? 24, 1), 60)
  const context = options?.context
    ? normalizeMemberMediaContext(options.context)
    : ''

  const rows = await db
    .select({ mediaId: sfMediaOwners.mediaId })
    .from(sfMediaOwners)
    .where(
      context
        ? and(eq(sfMediaOwners.userId, uid), eq(sfMediaOwners.context, context))
        : and(
            eq(sfMediaOwners.userId, uid),
            notInArray(sfMediaOwners.context, [...PRIVATE_MEMBER_MEDIA_CONTEXTS]),
          ),
    )
    .orderBy(desc(sfMediaOwners.createdAt))
    .limit(Math.min(limit * 3, 180))

  const resolved = await Promise.all(
    rows.map((row) =>
      resolveMediaById(row.mediaId, { size: 'thumbnail', preferWebp: true }),
    ),
  )
  return resolved
    .filter((m): m is ResolvedMedia => {
      if (!m) return false
      const mime = (m.mimeType || '').trim()
      if (!mime) return true
      return isMemberLibraryMimeAllowed(mime, options?.includeVideo === true)
    })
    .slice(0, limit)
}

/**
 * Organizer library files: `sf_media_owners` for that owner, newest first.
 * Optional folder filter uses the asset category id.
 */
export async function listOrganizerLibraryMedia(
  ownerUserId: string,
  options?: { categoryId?: string; limit?: number },
): Promise<ResolvedMedia[]> {
  const uid = ownerUserId.trim()
  if (!uid) return []
  const limit = Math.min(Math.max(options?.limit ?? 60, 1), 200)
  const categoryId = String(options?.categoryId ?? '').trim()
  const filterFolder = Boolean(categoryId && categoryId !== 'all')

  const rows = await db
    .select({ mediaId: sfMediaOwners.mediaId })
    .from(sfMediaOwners)
    .where(
      and(
        eq(sfMediaOwners.userId, uid),
        notInArray(sfMediaOwners.context, [...PRIVATE_MEMBER_MEDIA_CONTEXTS]),
      ),
    )
    .orderBy(desc(sfMediaOwners.createdAt))
    .limit(filterFolder ? 200 : limit)

  const resolved = await Promise.all(
    rows.map(async (row) => {
      if (filterFolder) {
        const asset = await getMediaAsset(row.mediaId)
        if (!asset || (asset.categoryId || '') !== categoryId) return null
      }
      return resolveMediaById(row.mediaId, { size: 'thumbnail', preferWebp: true })
    }),
  )
  return resolved.filter((m): m is ResolvedMedia => m != null).slice(0, limit)
}
