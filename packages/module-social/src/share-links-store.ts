/**
 * product:social share + link persistence.
 * Link preview fetch is server-side, timed out, and size-capped.
 * Each hop re-checks the URL, resolves DNS, refuses private IPs, and
 * connects to the address that was checked.
 */

import 'server-only'

import { lookup as dnsLookup } from 'node:dns/promises'
import http, { type IncomingHttpHeaders, type IncomingMessage } from 'node:http'
import https from 'node:https'
import tls from 'node:tls'

import { and, desc, eq, inArray } from 'drizzle-orm'

import { db } from '@/core/db'

import { areBlocked } from './friends-store'
import type { CanInteractContext } from './interact'
import { getMemberBannedAt, isMemberAccountHidden } from './members-store'
import {
  canViewerSeePost,
  filterPostsForEngagementViewer,
  findPost,
  hydratePostsMedia,
  loadCanViewPostContext,
} from './posts-store'
import {
  canViewPost,
  toPostRecord,
  type CanViewPostContext,
  type PostAudience,
  type PostRecord,
} from './posts'
import {
  classifyLinkUrl,
  decideCreateLinkPost,
  decideCreateSharePost,
  isPrivateOrInternalHostname,
  resolveShareCard,
  type LinkPreviewSnapshot,
  type ShareCard,
  type ShareLinkMutationResult,
} from './share-links'
import { sfSocialPosts } from '@/modules/social/schema'

const LINK_FETCH_TIMEOUT_MS = 4_000
const LINK_FETCH_MAX_BYTES = 64_000
const LINK_FETCH_MAX_HOPS = 3
const LINK_PREVIEW_EMPTY: LinkPreviewSnapshot = {
  title: null,
  description: null,
  imageUrl: null,
}

export type LinkPreviewHopResponse = {
  status: number
  location: string | null
  contentType: string
  body: string
}

/** Test seam: inject DNS and the pinned hop request. */
export type LinkPreviewFetchDeps = {
  lookupHostname?: (hostname: string) => Promise<string[]>
  requestHop?: (
    url: URL,
    ip: string,
    signal: AbortSignal,
  ) => Promise<LinkPreviewHopResponse>
}

async function insertPostRow(post: PostRecord): Promise<void> {
  await db.insert(sfSocialPosts).values({
    id: post.id,
    authorUserId: post.authorUserId,
    body: post.body,
    kind: post.kind,
    audience: post.audience,
    groupId: post.groupId,
    pageId: post.pageId,
    sharedPostId: post.sharedPostId,
    linkUrl: post.linkUrl,
    linkTitle: post.linkTitle,
    linkDescription: post.linkDescription,
    linkImageUrl: post.linkImageUrl,
    pollOptions: post.pollOptions,
    pollClosedAt: post.pollClosedAt,
    placeLabel: post.placeLabel,
    mapsPinId: post.mapsPinId,
    placeLat: post.placeLat,
    placeLng: post.placeLng,
    staffHidden: post.staffHidden,
    pendingReview: post.pendingReview,
    groupHold: post.groupHold,
    groupModeratorHidden: post.groupModeratorHidden,
    isAnnouncement: post.isAnnouncement,
    isSticky: post.isSticky,
    editedAt: post.editedAt,
    extensions: post.extensions,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
  })
}

function metaContent(html: string, property: string): string | null {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${property}["'][^>]+content=["']([^"']+)["']`,
    'i',
  )
  const alt = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${property}["']`,
    'i',
  )
  const match = html.match(re) ?? html.match(alt)
  const value = match?.[1]?.trim()
  return value || null
}

function titleFromHtml(html: string): string | null {
  const og = metaContent(html, 'og:title')
  if (og) return og
  const match = html.match(/<title[^>]*>([^<]*)<\/title>/i)
  const value = match?.[1]?.trim()
  return value || null
}

function headerValue(
  headers: IncomingHttpHeaders,
  name: string,
): string | null {
  const raw = headers[name]
  if (Array.isArray(raw)) return raw[0]?.trim() || null
  const value = raw?.trim()
  return value || null
}

function bareResolvedAddress(address: string): string {
  return address.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0] ?? ''
}

async function defaultLookupHostname(hostname: string): Promise<string[]> {
  const rows = await dnsLookup(hostname, { all: true, verbatim: true })
  return rows.map((row) => row.address)
}

async function resolveCheckedPublicAddresses(
  hostname: string,
  lookupHostname: (hostname: string) => Promise<string[]>,
): Promise<string[] | null> {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '')
  if (!host || isPrivateOrInternalHostname(host)) return null
  let resolved: string[]
  try {
    resolved = await lookupHostname(host)
  } catch {
    return null
  }
  if (resolved.length === 0) return null
  const checked: string[] = []
  for (const raw of resolved) {
    const address = bareResolvedAddress(raw)
    if (!address || isPrivateOrInternalHostname(address)) return null
    checked.push(address)
  }
  return checked
}

function readCappedBody(
  res: IncomingMessage,
  signal: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let total = 0
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      resolve(Buffer.concat(chunks).toString('utf8'))
    }
    const fail = (error: unknown) => {
      if (settled) return
      settled = true
      reject(error)
    }
    res.on('data', (chunk: Buffer) => {
      if (total >= LINK_FETCH_MAX_BYTES) {
        res.destroy()
        return
      }
      const remaining = LINK_FETCH_MAX_BYTES - total
      const slice = chunk.subarray(0, remaining)
      chunks.push(slice)
      total += slice.byteLength
      if (total >= LINK_FETCH_MAX_BYTES) res.destroy()
    })
    res.on('end', finish)
    res.on('close', finish)
    res.on('error', (error) => {
      if (total > 0) finish()
      else fail(error)
    })
    if (signal.aborted) {
      res.destroy()
      fail(signal.reason ?? new Error('aborted'))
    }
  })
}

async function requestPinnedHop(
  url: URL,
  ip: string,
  signal: AbortSignal,
): Promise<LinkPreviewHopResponse> {
  const isHttps = url.protocol === 'https:'
  const lib = isHttps ? https : http
  const port = url.port ? Number(url.port) : isHttps ? 443 : 80
  const path = `${url.pathname}${url.search}`
  const servername = url.hostname.replace(/^\[|\]$/g, '')

  return await new Promise((resolve, reject) => {
    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: ip,
        port,
        path,
        method: 'GET',
        headers: {
          Host: url.host,
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'Accept-Encoding': 'identity',
          'User-Agent': 'StarforgeSocialLinkPreview/1.0',
        },
        signal,
        ...(isHttps
          ? {
              servername,
              checkServerIdentity: (
                _host: string,
                cert: tls.PeerCertificate,
              ) => tls.checkServerIdentity(servername, cert),
            }
          : {}),
      },
      (res) => {
        void readCappedBody(res, signal)
          .then((body) => {
            resolve({
              status: res.statusCode ?? 0,
              location: headerValue(res.headers, 'location'),
              contentType: (
                headerValue(res.headers, 'content-type') ?? ''
              ).toLowerCase(),
              body,
            })
          })
          .catch(reject)
      },
    )
    req.on('error', reject)
    req.end()
  })
}

function snapshotFromHtml(html: string): LinkPreviewSnapshot {
  const clipped = html.slice(0, LINK_FETCH_MAX_BYTES)
  return {
    title: titleFromHtml(clipped),
    description: metaContent(clipped, 'og:description'),
    imageUrl: metaContent(clipped, 'og:image'),
  }
}

function isRedirectStatus(status: number): boolean {
  return (
    status === 301 ||
    status === 302 ||
    status === 303 ||
    status === 307 ||
    status === 308
  )
}

/**
 * Fetch a public link preview. Call only after classifyLinkUrl accepted the URL.
 * Redirects are followed manually. Each hop re-runs classifyLinkUrl, resolves
 * DNS, refuses private IPs, and connects to the checked address.
 * Failures return an empty snapshot — the URL still saves.
 */
export async function fetchLinkPreview(
  url: string,
  deps?: LinkPreviewFetchDeps,
): Promise<LinkPreviewSnapshot> {
  const lookupHostname = deps?.lookupHostname ?? defaultLookupHostname
  const requestHop = deps?.requestHop ?? requestPinnedHop
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), LINK_FETCH_TIMEOUT_MS)
    try {
      let current = url
      for (let hop = 0; hop < LINK_FETCH_MAX_HOPS; hop += 1) {
        const classified = classifyLinkUrl(current)
        if (!classified.ok) return LINK_PREVIEW_EMPTY
        let parsed: URL
        try {
          parsed = new URL(classified.url)
        } catch {
          return LINK_PREVIEW_EMPTY
        }
        const addresses = await resolveCheckedPublicAddresses(
          parsed.hostname,
          lookupHostname,
        )
        const ip = addresses?.[0]
        if (!ip) return LINK_PREVIEW_EMPTY
        const res = await requestHop(parsed, ip, controller.signal)
        if (isRedirectStatus(res.status)) {
          if (!res.location) return LINK_PREVIEW_EMPTY
          try {
            current = new URL(res.location, parsed).toString()
          } catch {
            return LINK_PREVIEW_EMPTY
          }
          continue
        }
        if (res.status < 200 || res.status >= 300) return LINK_PREVIEW_EMPTY
        if (
          !res.contentType.includes('html') &&
          !res.contentType.includes('xml')
        ) {
          return LINK_PREVIEW_EMPTY
        }
        return snapshotFromHtml(res.body)
      }
      return LINK_PREVIEW_EMPTY
    } finally {
      clearTimeout(timer)
    }
  } catch {
    return LINK_PREVIEW_EMPTY
  }
}

export async function createLinkPost(input: {
  authorUserId: string
  url: string
  body?: string
  audience?: PostAudience | string
  groupId?: string | null
  pageId?: string | null
  extensions?: Record<string, unknown>
  /** Test / caller-injected preview skips network fetch. */
  preview?: LinkPreviewSnapshot | null
}): Promise<ShareLinkMutationResult> {
  const authorUserId = input.authorUserId.trim()
  const actorBannedAt = authorUserId ? await getMemberBannedAt(authorUserId) : null

  const { loadSocialModuleSettings } = await import('./settings')
  const { isComposerPostKindEnabled } = await import('./pack-settings')
  const pack = await loadSocialModuleSettings()
  const linkOpts = {
    kindEnabled: isComposerPostKindEnabled('link', pack.settings),
    holdForStaffReview: pack.settings.holdNewPostsForReview,
    blockedWords: pack.settings.blockedWords,
  }

  // Refuse private hostname literals before fetch. Preview fetch re-checks
  // redirects and DNS; a refused fetch still saves the URL with an empty snapshot.
  const gate = decideCreateLinkPost(
    {
      authorUserId,
      url: input.url,
      body: input.body,
      audience: input.audience,
      groupId: input.groupId,
      pageId: input.pageId,
      extensions: input.extensions,
      actorBannedAt,
      preview: null,
    },
    linkOpts,
  )
  if (!gate.ok) return gate

  const preview =
    input.preview !== undefined
      ? input.preview
      : await fetchLinkPreview(gate.post.linkUrl!)

  const decided = decideCreateLinkPost(
    {
      authorUserId,
      url: input.url,
      body: input.body,
      audience: input.audience,
      groupId: input.groupId,
      pageId: input.pageId,
      extensions: input.extensions,
      actorBannedAt,
      preview,
    },
    {
      now: gate.post.createdAt,
      newId: () => gate.post.id,
      ...linkOpts,
    },
  )
  if (!decided.ok) return decided

  const { applyGroupWallPolicyForPost } = await import('./groups-store')
  const policy = await applyGroupWallPolicyForPost(decided.post)
  if (!policy.ok) return { ok: false, reason: 'invalid' }

  try {
    await insertPostRow(policy.post)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  try {
    const { syncPostMentionsAndTags } = await import('./mentions-tags-saves-store')
    await syncPostMentionsAndTags(
      policy.post.id,
      policy.post.authorUserId,
      policy.post.body,
    )
  } catch {
    // Soft-fail — post row stays; tags/mentions can be repaired on edit.
  }
  return { ok: true, post: policy.post }
}

export async function createSharePost(input: {
  authorUserId: string
  sharedPostId: string
  body?: string
  audience?: PostAudience | string
  groupId?: string | null
  pageId?: string | null
  extensions?: Record<string, unknown>
}): Promise<ShareLinkMutationResult> {
  const authorUserId = input.authorUserId.trim()
  const sharedPostId = input.sharedPostId.trim()
  let target = await findPost(sharedPostId)
  // Sharing a share card points at the original, the same way Facebook does.
  if (target?.kind === 'share' && target.sharedPostId) {
    const original = await findPost(target.sharedPostId)
    if (original) target = original
  }
  const actorBannedAt = authorUserId ? await getMemberBannedAt(authorUserId) : null

  const otherId = target?.authorUserId ?? ''
  const [blocked, actorHidden, otherHidden, otherBannedAt, canViewTarget] =
    await Promise.all([
      target && authorUserId && otherId && authorUserId !== otherId
        ? areBlocked(authorUserId, otherId)
        : Promise.resolve(false),
      authorUserId ? isMemberAccountHidden(authorUserId) : Promise.resolve(false),
      otherId && authorUserId !== otherId
        ? isMemberAccountHidden(otherId)
        : Promise.resolve(false),
      otherId ? getMemberBannedAt(otherId) : Promise.resolve(null),
      target
        ? canViewerSeePost(authorUserId, target)
        : Promise.resolve(false),
    ])

  const interact: CanInteractContext = {
    isBlocked: blocked,
    actorHidden,
    otherHidden,
    actorBannedAt,
    otherBannedAt,
  }

  const { loadSocialModuleSettings } = await import('./settings')
  const { isComposerPostKindEnabled } = await import('./pack-settings')
  const pack = await loadSocialModuleSettings()
  const decided = decideCreateSharePost(
    target,
    {
      authorUserId,
      sharedPostId: target?.id ?? sharedPostId,
      body: input.body,
      audience: input.audience,
      groupId: input.groupId,
      pageId: input.pageId,
      extensions: input.extensions,
      actorBannedAt,
      interact,
      canViewTarget,
    },
    {
      kindEnabled: isComposerPostKindEnabled('share', pack.settings),
      holdForStaffReview: pack.settings.holdNewPostsForReview,
      blockedWords: pack.settings.blockedWords,
    },
  )
  if (!decided.ok) return decided

  const { applyGroupWallPolicyForPost } = await import('./groups-store')
  const policy = await applyGroupWallPolicyForPost(decided.post)
  if (!policy.ok) return { ok: false, reason: 'invalid' }

  try {
    await insertPostRow(policy.post)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  try {
    const { syncPostMentionsAndTags } = await import('./mentions-tags-saves-store')
    await syncPostMentionsAndTags(
      policy.post.id,
      policy.post.authorUserId,
      policy.post.body,
    )
  } catch {
    // Soft-fail — post row stays; tags/mentions can be repaired on edit.
  }
  return { ok: true, post: policy.post }
}

export type ShareEngagementRow = {
  sharePostId: string
  targetPostId: string
  authorUserId: string
  createdAt: Date
}

/**
 * Bulk share engagement for feed cards. Counts + recent sharer rows per
 * original post id (`shared_post_id`). Staff-hidden / pending shares omitted.
 * Per-viewer `canViewPost` drops a private share, a blocked sharer, and a
 * hidden sharer.
 */
export async function listShareEngagementByTargetIds(
  targetPostIds: string[],
  viewerUserId: string | null = null,
): Promise<ShareEngagementRow[]> {
  const ids = [...new Set(targetPostIds.map((id) => id.trim()).filter(Boolean))]
  if (ids.length === 0) return []
  try {
    const rows = await db
      .select()
      .from(sfSocialPosts)
      .where(
        and(
          eq(sfSocialPosts.kind, 'share'),
          inArray(sfSocialPosts.sharedPostId, ids),
          eq(sfSocialPosts.staffHidden, false),
          eq(sfSocialPosts.pendingReview, false),
          eq(sfSocialPosts.groupHold, false),
          eq(sfSocialPosts.groupModeratorHidden, false),
        ),
      )
      .orderBy(desc(sfSocialPosts.createdAt))
    const posts = rows.flatMap((row) => {
      const mapped = toPostRecord(row)
      return mapped?.sharedPostId?.trim() ? [mapped] : []
    })
    const visible = await filterPostsForEngagementViewer(viewerUserId, posts)
    return visible.map((post) => ({
      sharePostId: post.id,
      targetPostId: String(post.sharedPostId).trim(),
      authorUserId: post.authorUserId,
      createdAt: post.createdAt,
    }))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

function unreadShareContext(viewerUserId: string | null): CanViewPostContext {
  return {
    viewerUserId: viewerUserId?.trim() || null,
    areFriends: false,
    isBlocked: false,
    authorHidden: false,
    isGroupMember: false,
    isPageLiker: false,
    isPageAdmin: false,
    canManagePosts: false,
  }
}

/** Resolve a share card for a viewer (omits target when canViewPost denies). */
export async function getShareCard(
  viewerUserId: string | null,
  sharePostId: string,
): Promise<ShareCard | null> {
  const share = await findPost(sharePostId)
  if (!share || share.kind !== 'share') return null
  const target = share.sharedPostId ? await findPost(share.sharedPostId) : null
  const viewCtx = target
    ? await loadCanViewPostContext(viewerUserId, target)
    : unreadShareContext(viewerUserId)
  return resolveShareCard(share, target, viewCtx)
}

const SHARE_CARD_ALLOW_CTX: CanViewPostContext = {
  viewerUserId: 'share-card',
  areFriends: true,
  isBlocked: false,
  authorHidden: false,
  isGroupMember: true,
  isPageLiker: true,
  isPageAdmin: true,
  canManagePosts: true,
  guestCanReadPublic: true,
  hostCanView: true,
}

/** Share cards for the posts on one feed page. Visibility facts load once. */
export async function listShareCards(
  viewerUserId: string | null,
  sharePostIds: string[],
): Promise<Map<string, ShareCard>> {
  const ids = [...new Set(sharePostIds.map((id) => id.trim()).filter(Boolean))]
  const cards = new Map<string, ShareCard>()
  if (ids.length === 0) return cards
  try {
    const shareRows = await db
      .select()
      .from(sfSocialPosts)
      .where(inArray(sfSocialPosts.id, ids))
    const shares = shareRows
      .map((row) => toPostRecord(row))
      .filter((row): row is PostRecord => row != null && row.kind === 'share')
    if (shares.length === 0) return cards
    const hydratedShares = await hydratePostsMedia(shares)
    const targetIds = [
      ...new Set(
        hydratedShares
          .map((share) => share.sharedPostId?.trim() ?? '')
          .filter(Boolean),
      ),
    ]
    const targetRows =
      targetIds.length > 0
        ? await db.select().from(sfSocialPosts).where(inArray(sfSocialPosts.id, targetIds))
        : []
    const targets = await hydratePostsMedia(
      targetRows
        .map((row) => toPostRecord(row))
        .filter((row): row is PostRecord => Boolean(row)),
    )
    const visibleTargets = await filterPostsForEngagementViewer(viewerUserId, targets)
    const visibleTargetIds = new Set(visibleTargets.map((post) => post.id))
    for (const target of targets) {
      if (target.kind !== 'conversation') continue
      const viewCtx = await loadCanViewPostContext(viewerUserId, target)
      if (canViewPost(target, viewCtx)) visibleTargetIds.add(target.id)
      else visibleTargetIds.delete(target.id)
    }
    const targetById = new Map(targets.map((post) => [post.id, post]))
    const denyCtx = unreadShareContext(viewerUserId)
    for (const share of hydratedShares) {
      const targetId = share.sharedPostId?.trim() ?? ''
      const target = targetId ? (targetById.get(targetId) ?? null) : null
      const viewCtx =
        target && visibleTargetIds.has(target.id) ? SHARE_CARD_ALLOW_CTX : denyCtx
      cards.set(share.id, resolveShareCard(share, target, viewCtx))
    }
    return cards
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) return cards
    throw error
  }
}
