/**
 * product:social groups — categories, membership, wall posts, invite.
 *
 * Categories kind: general | team | association. Membership is unique per
 * (groupId, userId); a second invite updates the open row. canViewPost uses
 * isActiveGroupMember for audience=group. Invites call canInteract (block /
 * hidden / banned) — they do not re-derive the block rule.
 * Team tools (ranks, docs, announcements) live in group-tools.ts (slice 14).
 */

import { canInteract, isSocialBanned, type CanInteractContext } from './interact'
import {
  announceGroupPostWithMail,
  decideAddGroupDocument,
  decideAnnounceGroupPost,
  decideAssignGroupRank,
  decideCreateGroupRank,
  decideDeleteGroup,
  decideRemoveGroupMember,
  decideSeedDefaultGroupRanks,
  decideSetGroupFormDefinition,
  decideSetGroupMemberRole,
  decideStickyGroupPost,
  decideTransferGroup,
  decideUpdateGroupRank,
  recruitRankIdForNewMember,
  resolveGroupPermissions,
  type AddGroupDocumentInput,
  type AnnounceGroupPostInput,
  type AssignGroupRankInput,
  type CreateGroupRankInput,
  type DeleteGroupInput,
  type GroupAnnounceResult,
  type GroupDeleteResult,
  type GroupDocumentMutationResult,
  type GroupDocumentRecord,
  type GroupMemberToolsResult,
  type GroupRankMutationResult,
  type GroupRankRecord,
  type GroupTransferResult,
  type RemoveGroupMemberInput,
  type SeedDefaultGroupRanksInput,
  type SetGroupFormDefinitionInput,
  type SetGroupMemberRoleInput,
  type StickyGroupPostInput,
  type TransferGroupInput,
  type UpdateGroupRankInput,
} from './group-tools'
import {
  createPostRecord,
  type CreatePostInput,
  type PostMutationResult,
  type PostRecord,
} from './posts'

export const GROUP_CATEGORY_KINDS = ['general', 'team', 'association'] as const
export type GroupCategoryKind = (typeof GROUP_CATEGORY_KINDS)[number]

export const GROUP_VISIBILITIES = ['open', 'closed', 'invite'] as const
export type GroupVisibility = (typeof GROUP_VISIBILITIES)[number]

export const GROUP_STATUSES = ['draft', 'active'] as const
export type GroupStatus = (typeof GROUP_STATUSES)[number]

export const GROUP_MODERATIONS = [
  'not_moderated',
  'moderated',
  'admins_only',
] as const
export type GroupModeration = (typeof GROUP_MODERATIONS)[number]

export const GROUP_MEMBER_ROLES = ['owner', 'admin', 'member'] as const
export type GroupMemberRole = (typeof GROUP_MEMBER_ROLES)[number]

export const GROUP_MEMBER_STATUSES = ['active', 'invited', 'requested'] as const
export type GroupMemberStatus = (typeof GROUP_MEMBER_STATUSES)[number]

export type GroupCategoryRecord = {
  id: string
  name: string
  slug: string
  kind: GroupCategoryKind
  createdAt: Date
  updatedAt: Date
}

export type GroupRecord = {
  id: string
  name: string
  slug: string
  description: string
  coverMediaId: string | null
  categoryId: string
  visibility: GroupVisibility
  ownerUserId: string
  formDefinitionId: string | null
  status: GroupStatus
  /** Wall-post policy. Existing groups stay not_moderated. */
  moderation: GroupModeration
  /** Set when default ranks were offered once, or existing ranks were kept. */
  ranksSeededAt: Date | null
  verifiedAt: Date | null
  extensions: Record<string, unknown>
  createdAt: Date
  updatedAt: Date
}

export type GroupMemberRecord = {
  id: string
  groupId: string
  userId: string
  role: GroupMemberRole
  status: GroupMemberStatus
  invitedByUserId: string | null
  /** Optional team/association rank (slice 14). */
  rankId: string | null
  createdAt: Date
  updatedAt: Date
}

export type GroupRefuseReason =
  | 'invalid'
  | 'invalid_kind'
  | 'invalid_visibility'
  | 'not_found'
  | 'slug_taken'
  | 'not_member'
  | 'already_member'
  | 'already_invited'
  | 'not_invited'
  | 'not_requested'
  | 'not_admin'
  | 'not_open'
  | 'not_closed'
  /** Invite-only group: a stranger cannot create a membership row. */
  | 'invite_only'
  | 'blocked'
  | 'banned'
  | 'cannot_interact'
  | 'self'
  | 'not_owner'
  | 'not_team_tools'
  | 'protected_member'
  | 'unknown_media'
  | 'rank_required'
  | 'not_allowed'
  /** Pack allowGroups / tool switch is off, or creator role refuses. */
  | 'disabled'
  /** Pack maxGroupMembers reached. */
  | 'member_cap'
  | 'email_unverified'
  | 'draft_cap'
  | 'name_taken'
  | 'not_draft'
  | 'unknown_category'
  | 'invalid_moderation'
  | 'admins_only'
  | 'rank_cap'

export type GroupMutationResult =
  | { ok: true; group: GroupRecord }
  | { ok: false; reason: GroupRefuseReason }

export type GroupCategoryMutationResult =
  | { ok: true; category: GroupCategoryRecord }
  | { ok: false; reason: GroupRefuseReason }

export type GroupMemberMutationResult =
  | { ok: true; membership: GroupMemberRecord }
  | { ok: false; reason: GroupRefuseReason }

export type CreateGroupCategoryInput = {
  name: string
  slug?: string
  kind: GroupCategoryKind | string
}

export type CreateGroupInput = {
  name: string
  slug?: string
  description?: string
  coverMediaId?: string | null
  categoryId: string
  visibility?: GroupVisibility | string
  ownerUserId: string
  formDefinitionId?: string | null
  extensions?: Record<string, unknown>
}

export type InviteToGroupInput = {
  groupId: string
  actorUserId: string
  inviteeUserId: string
  interact: CanInteractContext
}

export type ApproveGroupJoinInput = {
  groupId: string
  actorUserId: string
  targetUserId: string
}

export type DeclineGroupJoinInput = {
  groupId: string
  actorUserId: string
  targetUserId: string
}

export type CreateGroupWallPostInput = CreatePostInput & {
  groupId: string
}

export function isGroupCategoryKind(value: string): value is GroupCategoryKind {
  return (GROUP_CATEGORY_KINDS as readonly string[]).includes(value)
}

export function isGroupVisibility(value: string): value is GroupVisibility {
  return (GROUP_VISIBILITIES as readonly string[]).includes(value)
}

export function isGroupStatus(value: string): value is GroupStatus {
  return (GROUP_STATUSES as readonly string[]).includes(value)
}

export function isGroupDraft(
  group: Pick<GroupRecord, 'status'> | null | undefined,
): boolean {
  return group?.status === 'draft'
}

export function isGroupActive(
  group: Pick<GroupRecord, 'status'> | null | undefined,
): boolean {
  return group?.status === 'active'
}

/** Trimmed name key for the application uniqueness check (case-insensitive). */
export function groupNameKey(name: string): string {
  return name.trim().toLowerCase()
}

export function groupNamesMatch(a: string, b: string): boolean {
  return groupNameKey(a) === groupNameKey(b)
}

/**
 * True when another draft or live group already uses this name.
 * Empty names do not collide. `exceptGroupId` skips the row being saved.
 */
export function groupNameTaken(
  rows: ReadonlyArray<{ id: string; name: string }>,
  name: string,
  exceptGroupId?: string | null,
): boolean {
  const key = groupNameKey(name)
  if (!key) return false
  const except = (exceptGroupId ?? '').trim()
  return rows.some(
    (row) => row.id.trim() !== except && groupNameKey(row.name) === key,
  )
}

/** Owner or Social staff may resume a draft. Strangers may not. */
export function viewerMayResumeGroupDraft(
  group: Pick<GroupRecord, 'status' | 'ownerUserId'> | null | undefined,
  viewerUserId: string | null | undefined,
  staffOverride = false,
): boolean {
  if (!group || group.status !== 'draft') return false
  if (staffOverride) return true
  const viewer = (viewerUserId ?? '').trim()
  return Boolean(viewer) && group.ownerUserId === viewer
}

/**
 * Wall / header / live tools. Active groups are open to the usual membership
 * rules. A draft is visible only to the owner or Social staff.
 */
export function groupVisibleToViewer(
  group: Pick<GroupRecord, 'status' | 'ownerUserId'> | null | undefined,
  viewerUserId: string | null | undefined,
  staffOverride = false,
): boolean {
  if (!group) return false
  if (group.status === 'active') return true
  return viewerMayResumeGroupDraft(group, viewerUserId, staffOverride)
}

/** Live join / invite / post / album / tools. Drafts refuse. */
export function groupAllowsLiveWrite(
  group: Pick<GroupRecord, 'status'> | null | undefined,
): boolean {
  return group?.status === 'active'
}

/** General, team, and association may activate. Team/association need the rank step first. */
export function groupCategoryMayActivate(
  kind: GroupCategoryKind | string | null | undefined,
): boolean {
  return kind === 'general' || kind === 'team' || kind === 'association'
}

export function groupTeamRankStepDone(
  group: Pick<GroupRecord, 'ranksSeededAt'> | null | undefined,
  rankCount = 0,
): boolean {
  if (!group) return false
  return Boolean(group.ranksSeededAt) || rankCount > 0
}

export function isGroupModeration(value: string): value is GroupModeration {
  return (GROUP_MODERATIONS as readonly string[]).includes(value)
}

export function normalizeGroupModeration(
  value: string | null | undefined,
): GroupModeration {
  const raw = (value ?? '').trim()
  return isGroupModeration(raw) ? raw : 'not_moderated'
}

/**
 * Group moderators are owner, admin, and a member rank with Moderate group.
 * Social staff is a separate grant (`canManagePosts`) and stays additive.
 */
export function isGroupModeratorMembership(
  row: GroupMemberRecord | null | undefined,
  rank?: { groupId: string; canModerateGroup?: boolean } | null,
): boolean {
  if (canManageGroupMembers(row)) return true
  if (!isActiveGroupMember(row) || row!.role !== 'member') return false
  if (!rank || rank.groupId !== row!.groupId) return false
  return rank.canModerateGroup === true
}

/**
 * Who may write a wall post under the stored moderation value.
 * Non-members cannot post. Staff bypass is additive for a member on admins_only.
 */
export function decideGroupWallWrite(
  membership: GroupMemberRecord | null,
  group: Pick<GroupRecord, 'status' | 'moderation'> | null | undefined,
  authorUserId: string,
  opts?: { staffCanManage?: boolean },
):
  | { ok: true; hold: boolean }
  | { ok: false; reason: 'invalid' | 'admins_only' } {
  const author = authorUserId.trim()
  if (!author) return { ok: false, reason: 'invalid' }
  if (group && !groupAllowsLiveWrite(group)) {
    return { ok: false, reason: 'invalid' }
  }
  if (!isActiveGroupMember(membership) || membership!.userId !== author) {
    return { ok: false, reason: 'invalid' }
  }
  const moderation = normalizeGroupModeration(group?.moderation)
  if (moderation === 'admins_only') {
    const allowed =
      membership!.role === 'owner' ||
      membership!.role === 'admin' ||
      opts?.staffCanManage === true
    if (!allowed) return { ok: false, reason: 'admins_only' }
  }
  return { ok: true, hold: moderation === 'moderated' }
}

export function isGroupMemberRole(value: string): value is GroupMemberRole {
  return (GROUP_MEMBER_ROLES as readonly string[]).includes(value)
}

export function isGroupMemberStatus(value: string): value is GroupMemberStatus {
  return (GROUP_MEMBER_STATUSES as readonly string[]).includes(value)
}

/** Active membership is the only input that makes isGroupMember true. */
export function isActiveGroupMember(
  row: GroupMemberRecord | null | undefined,
): boolean {
  return row?.status === 'active'
}

export function canManageGroupMembers(
  row: GroupMemberRecord | null | undefined,
): boolean {
  if (!isActiveGroupMember(row)) return false
  return row!.role === 'owner' || row!.role === 'admin'
}

/** Permalink / directory path for a group. */
export function groupHref(slug: string): string {
  return `/feed/g/${encodeURIComponent(slug.trim())}`
}

/**
 * Media serve path for a stored group cover id.
 * Empty when unset — the page must not render a cover img.
 */
export function groupCoverMediaSrc(
  coverMediaId: string | null | undefined,
): string {
  const id = (coverMediaId ?? '').trim()
  return id ? `/api/media/${encodeURIComponent(id)}` : ''
}

/**
 * Group page shell flags for `/feed/g/[slug]`.
 * Cover src is set only when coverMediaId is stored. Member roster and wall
 * are for active members; non-members (and strangers) see neither. Manager
 * tools and staff pending-join review stay additive outside this helper.
 */
export function buildGroupPageShell(input: {
  coverMediaId: string | null | undefined
  membership: GroupMemberRecord | null | undefined
  extensions?: Record<string, unknown> | null
}): {
  coverSrc: string | null
  coverFrame: { x: number; y: number; zoom: number } | null
  showMembersList: boolean
  showWall: boolean
} {
  const coverSrc = groupCoverMediaSrc(input.coverMediaId) || null
  const isMember = isActiveGroupMember(input.membership)
  return {
    coverSrc,
    coverFrame: coverSrc ? readEntityCoverFrame(input.extensions) : null,
    showMembersList: isMember,
    showWall: isMember,
  }
}

/** Normalize a display name into a URL slug. */
export function slugifyGroupLabel(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

export function decideCreateGroupCategory(
  input: CreateGroupCategoryInput,
  opts?: { now?: Date; newId?: () => string; slugTaken?: boolean },
): GroupCategoryMutationResult {
  const name = input.name.trim()
  if (!name) return { ok: false, reason: 'invalid' }
  const kindRaw = typeof input.kind === 'string' ? input.kind.trim() : ''
  if (!isGroupCategoryKind(kindRaw)) return { ok: false, reason: 'invalid_kind' }
  const slug = (input.slug?.trim() || slugifyGroupLabel(name)).trim()
  if (!slug) return { ok: false, reason: 'invalid' }
  if (opts?.slugTaken) return { ok: false, reason: 'slug_taken' }

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  return {
    ok: true,
    category: {
      id: newId(),
      name,
      slug,
      kind: kindRaw,
      createdAt: now,
      updatedAt: now,
    },
  }
}

export function decideCreateGroup(
  input: CreateGroupInput,
  opts?: {
    now?: Date
    newId?: () => string
    categoryExists?: boolean
    slugTaken?: boolean
    ownerBannedAt?: Date | null
    /** Pack allowGroups. Default true. */
    allowGroups?: boolean
    /** Creator role gate. Default true. */
    canCreate?: boolean
    /**
     * When true, new groups stay unverified until staff sets verifiedAt.
     * When false, create stamps verifiedAt.
     */
    groupsNeedApproval?: boolean
    /** Pack default join rule when input.visibility is blank. */
    defaultJoinRule?: GroupVisibility | string
    /** Pack allowGroupJoinForm. Blank form id when false. */
    allowGroupJoinForm?: boolean
    /** Application uniqueness — another draft or live group already has this name. */
    nameTaken?: boolean
  },
):
  | { ok: true; group: GroupRecord; ownerMembership: GroupMemberRecord }
  | { ok: false; reason: GroupRefuseReason } {
  const ownerUserId = input.ownerUserId.trim()
  const name = input.name.trim()
  const categoryId = input.categoryId.trim()
  if (!ownerUserId || !name || !categoryId) return { ok: false, reason: 'invalid' }
  if (opts?.allowGroups === false) return { ok: false, reason: 'disabled' }
  if (opts?.canCreate === false) return { ok: false, reason: 'not_allowed' }
  if (isSocialBanned(opts?.ownerBannedAt ?? null)) {
    return { ok: false, reason: 'banned' }
  }
  if (opts?.categoryExists === false) return { ok: false, reason: 'not_found' }
  if (opts?.nameTaken) return { ok: false, reason: 'name_taken' }

  const slug = (input.slug?.trim() || slugifyGroupLabel(name)).trim()
  if (!slug) return { ok: false, reason: 'invalid' }
  if (opts?.slugTaken) return { ok: false, reason: 'slug_taken' }

  const defaultRule =
    typeof opts?.defaultJoinRule === 'string' && opts.defaultJoinRule.trim()
      ? opts.defaultJoinRule.trim()
      : 'open'
  const visibilityRaw =
    typeof input.visibility === 'string' && input.visibility.trim()
      ? input.visibility.trim()
      : defaultRule
  if (!isGroupVisibility(visibilityRaw)) {
    return { ok: false, reason: 'invalid_visibility' }
  }

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const groupId = newId()
  const joinFormAllowed = opts?.allowGroupJoinForm !== false
  const group: GroupRecord = {
    id: groupId,
    name,
    slug,
    description: (input.description ?? '').trim(),
    coverMediaId: input.coverMediaId?.trim() || null,
    categoryId,
    visibility: visibilityRaw,
    ownerUserId,
    formDefinitionId: joinFormAllowed ? input.formDefinitionId?.trim() || null : null,
    status: 'active',
    moderation: 'not_moderated',
    ranksSeededAt: null,
    // Stamp verified when pack says approval is not required; otherwise leave null.
    verifiedAt: opts?.groupsNeedApproval === false ? now : null,
    extensions: input.extensions ?? {},
    createdAt: now,
    updatedAt: now,
  }
  const ownerMembership: GroupMemberRecord = {
    id: newId(),
    groupId,
    userId: ownerUserId,
    role: 'owner',
    status: 'active',
    invitedByUserId: null,
    rankId: null,
    createdAt: now,
    updatedAt: now,
  }
  return { ok: true, group, ownerMembership }
}

export type CreateGroupDraftInput = {
  name: string
  description?: string
  coverMediaId?: string | null
  categoryId: string
  visibility?: GroupVisibility | string
  ownerUserId: string
  extensions?: Record<string, unknown>
}

export type UpdateGroupDraftInput = {
  groupId: string
  actorUserId: string
  categoryId?: string
  name?: string
  description?: string
  coverMediaId?: string | null
  visibility?: GroupVisibility | string
}

export type ActivateGroupInput = {
  groupId: string
  actorUserId: string
}

/**
 * Member draft create (wizard). Caps apply even for staff. groupsNeedApproval only
 * stamps verifiedAt — it does not block create. Join-form id is not set on create.
 * Draft slug is the group id.
 */
export function decideCreateGroupDraft(
  input: CreateGroupDraftInput,
  opts?: {
    now?: Date
    newId?: () => string
    emailVerified?: boolean
    ownerBannedAt?: Date | null
    allowGroups?: boolean
    canCreate?: boolean
    groupsNeedApproval?: boolean
    defaultJoinRule?: GroupVisibility | string
    draftCount?: number
    groupDraftsPerUser?: number
    categoryExists?: boolean
    nameTaken?: boolean
  },
):
  | { ok: true; group: GroupRecord; ownerMembership: GroupMemberRecord }
  | { ok: false; reason: GroupRefuseReason } {
  const ownerUserId = input.ownerUserId.trim()
  if (!ownerUserId) return { ok: false, reason: 'invalid' }
  if (opts?.emailVerified !== true) return { ok: false, reason: 'email_unverified' }
  if (opts?.allowGroups === false) return { ok: false, reason: 'disabled' }
  if (opts?.canCreate === false) return { ok: false, reason: 'not_allowed' }
  if (isSocialBanned(opts?.ownerBannedAt ?? null)) {
    return { ok: false, reason: 'banned' }
  }

  const draftCap = opts?.groupDraftsPerUser
  const draftCount = opts?.draftCount ?? 0
  if (
    typeof draftCap === 'number' &&
    Number.isInteger(draftCap) &&
    draftCap >= 0 &&
    draftCount >= draftCap
  ) {
    return { ok: false, reason: 'draft_cap' }
  }

  const categoryId = input.categoryId.trim()
  if (!categoryId) return { ok: false, reason: 'invalid' }
  if (opts?.categoryExists === false) return { ok: false, reason: 'unknown_category' }

  const name = (input.name ?? '').trim()
  if (!name) return { ok: false, reason: 'invalid' }
  if (opts?.nameTaken) return { ok: false, reason: 'name_taken' }

  const defaultRule =
    typeof opts?.defaultJoinRule === 'string' && opts.defaultJoinRule.trim()
      ? opts.defaultJoinRule.trim()
      : 'open'
  const visibilityRaw =
    typeof input.visibility === 'string' && input.visibility.trim()
      ? input.visibility.trim()
      : defaultRule
  if (!isGroupVisibility(visibilityRaw)) {
    return { ok: false, reason: 'invalid_visibility' }
  }

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const groupId = newId()
  const group: GroupRecord = {
    id: groupId,
    name,
    slug: groupId,
    description: (input.description ?? '').trim(),
    coverMediaId: input.coverMediaId?.trim() || null,
    categoryId,
    visibility: visibilityRaw,
    ownerUserId,
    formDefinitionId: null,
    status: 'draft',
    moderation: 'not_moderated',
    ranksSeededAt: null,
    verifiedAt: opts?.groupsNeedApproval === false ? now : null,
    extensions: input.extensions ?? {},
    createdAt: now,
    updatedAt: now,
  }
  const ownerMembership: GroupMemberRecord = {
    id: newId(),
    groupId,
    userId: ownerUserId,
    role: 'owner',
    status: 'active',
    invitedByUserId: null,
    rankId: null,
    createdAt: now,
    updatedAt: now,
  }
  return { ok: true, group, ownerMembership }
}

/**
 * Owner or Social staff update a draft. A save that keeps this row’s current
 * name is allowed even when that name is duplicated. A rename to a taken name
 * is refused. Join-form id stays off the draft.
 */
export function decideUpdateGroupDraft(
  group: GroupRecord | null,
  input: UpdateGroupDraftInput,
  opts?: {
    now?: Date
    staffOverride?: boolean
    nameTaken?: boolean
    categoryExists?: boolean
  },
): GroupMutationResult {
  if (!group) return { ok: false, reason: 'not_found' }
  if (group.status !== 'draft') return { ok: false, reason: 'not_draft' }
  const actor = input.actorUserId.trim()
  if (!actor || group.id.trim() !== input.groupId.trim()) {
    return { ok: false, reason: 'invalid' }
  }
  if (group.ownerUserId !== actor && !opts?.staffOverride) {
    return { ok: false, reason: 'not_owner' }
  }

  let categoryId = group.categoryId
  if (input.categoryId !== undefined) {
    const nextCategory = input.categoryId.trim()
    if (!nextCategory) return { ok: false, reason: 'invalid' }
    if (opts?.categoryExists === false) {
      return { ok: false, reason: 'unknown_category' }
    }
    categoryId = nextCategory
  }

  let name = group.name
  if (input.name !== undefined) {
    name = input.name.trim()
    if (!name) return { ok: false, reason: 'invalid' }
    if (!groupNamesMatch(name, group.name) && opts?.nameTaken) {
      return { ok: false, reason: 'name_taken' }
    }
  }

  let visibility = group.visibility
  if (input.visibility !== undefined) {
    const raw =
      typeof input.visibility === 'string' ? input.visibility.trim() : ''
    if (!isGroupVisibility(raw)) return { ok: false, reason: 'invalid_visibility' }
    visibility = raw
  }

  const now = opts?.now ?? new Date()
  return {
    ok: true,
    group: {
      ...group,
      categoryId,
      name,
      description:
        input.description !== undefined
          ? input.description.trim()
          : group.description,
      coverMediaId:
        input.coverMediaId !== undefined
          ? input.coverMediaId?.trim() || null
          : group.coverMediaId,
      visibility,
      formDefinitionId: null,
      updatedAt: now,
    },
  }
}

/**
 * Activate a draft. Team and association stay draft until the rank step.
 * Slugifies the current name; empty or taken slug keeps the group id.
 */
export function decideActivateGroup(
  group: GroupRecord | null,
  input: ActivateGroupInput,
  opts?: {
    now?: Date
    staffOverride?: boolean
    categoryKind?: GroupCategoryKind | string | null
    slugTaken?: boolean
    nameTaken?: boolean
    rankCount?: number
  },
): GroupMutationResult {
  if (!group) return { ok: false, reason: 'not_found' }
  if (group.status !== 'draft') return { ok: false, reason: 'not_draft' }
  const actor = input.actorUserId.trim()
  if (!actor || group.id.trim() !== input.groupId.trim()) {
    return { ok: false, reason: 'invalid' }
  }
  if (group.ownerUserId !== actor && !opts?.staffOverride) {
    return { ok: false, reason: 'not_owner' }
  }
  if (!group.name.trim()) return { ok: false, reason: 'invalid' }
  if (!group.categoryId.trim()) return { ok: false, reason: 'invalid' }
  if (opts?.nameTaken) return { ok: false, reason: 'name_taken' }
  if (!groupCategoryMayActivate(opts?.categoryKind)) {
    return { ok: false, reason: 'not_allowed' }
  }
  if (
    (opts?.categoryKind === 'team' || opts?.categoryKind === 'association') &&
    !groupTeamRankStepDone(group, opts?.rankCount ?? 0)
  ) {
    return { ok: false, reason: 'not_allowed' }
  }

  const slugified = slugifyGroupLabel(group.name)
  const slug =
    !slugified || opts?.slugTaken ? group.id : slugified
  const now = opts?.now ?? new Date()
  return {
    ok: true,
    group: {
      ...group,
      slug,
      status: 'active',
      updatedAt: now,
    },
  }
}

/** Staff verify / clear verifiedAt on a group (admin list). */
export function decideSetGroupVerified(
  group: GroupRecord | null,
  verified: boolean,
  opts?: { now?: Date },
): GroupMutationResult {
  if (!group) return { ok: false, reason: 'not_found' }
  const now = opts?.now ?? new Date()
  return {
    ok: true,
    group: {
      ...group,
      verifiedAt: verified ? now : null,
      updatedAt: now,
    },
  }
}

/**
 * Owner / admin (or Social staff) set or clear the group cover.
 * Pan/zoom lives in `extensions.coverFrame` (Media ImageFrame shape).
 */
export function decideSetGroupCover(
  group: GroupRecord | null,
  actorMembership: GroupMemberRecord | null,
  input: {
    coverMediaId: string | null
    coverFrame?: { x: number; y: number; zoom: number } | null
  },
  opts?: { now?: Date; staffOverride?: boolean },
): GroupMutationResult {
  if (!group) return { ok: false, reason: 'not_found' }
  if (isGroupDraft(group) && !opts?.staffOverride && group.ownerUserId !== actorMembership?.userId) {
    return { ok: false, reason: 'not_found' }
  }
  const canEdit =
    Boolean(opts?.staffOverride) ||
    (isActiveGroupMember(actorMembership) &&
      (actorMembership!.role === 'owner' || actorMembership!.role === 'admin'))
  if (!canEdit) return { ok: false, reason: 'not_admin' }
  const now = opts?.now ?? new Date()
  const coverMediaId = input.coverMediaId?.trim() || null
  const extensions = { ...(group.extensions ?? {}) }
  if (coverMediaId && input.coverFrame) {
    extensions.coverFrame = input.coverFrame
  } else if (!coverMediaId) {
    delete extensions.coverFrame
  }
  return {
    ok: true,
    group: {
      ...group,
      coverMediaId,
      extensions,
      updatedAt: now,
    },
  }
}

/** Read Media-style cover frame from group/page extensions. */
export function readEntityCoverFrame(
  extensions: Record<string, unknown> | null | undefined,
): { x: number; y: number; zoom: number } | null {
  const raw = extensions?.coverFrame
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const row = raw as Record<string, unknown>
  const x = Number(row.x)
  const y = Number(row.y)
  const zoom = Number(row.zoom)
  if (![x, y, zoom].every(Number.isFinite)) return null
  return {
    x: Math.min(100, Math.max(0, x)),
    y: Math.min(100, Math.max(0, y)),
    zoom: Math.min(3, Math.max(1, zoom)),
  }
}

/**
 * Open group: any signed-in member becomes active.
 * Closed group: creates a requested row (admin approves later).
 * Invite group: an existing invited row still becomes active; otherwise
 * invite_only and no membership. A stranger cannot create a requested row.
 */
export function decideJoinGroup(
  group: GroupRecord | null,
  current: GroupMemberRecord | null,
  actorUserId: string,
  opts?: {
    now?: Date
    newId?: () => string
    actorBannedAt?: Date | null
    /** Active member count before this join. */
    activeMemberCount?: number
    /** Pack maxGroupMembers (0 = no cap). */
    maxGroupMembers?: number
    /** Pack allowGroups. Default true. */
    allowGroups?: boolean
    /** Recruit rank id when that seed rank exists. */
    recruitRankId?: string | null
  },
): GroupMemberMutationResult {
  if (!group) return { ok: false, reason: 'not_found' }
  if (!groupAllowsLiveWrite(group)) return { ok: false, reason: 'not_found' }
  const actor = actorUserId.trim()
  if (!actor) return { ok: false, reason: 'invalid' }
  if (opts?.allowGroups === false) return { ok: false, reason: 'disabled' }
  if (isSocialBanned(opts?.actorBannedAt ?? null)) {
    return { ok: false, reason: 'banned' }
  }
  if (current && current.groupId === group.id && current.userId === actor) {
    if (current.status === 'active') return { ok: false, reason: 'already_member' }
    if (current.status === 'invited') {
      const now = opts?.now ?? new Date()
      const max = opts?.maxGroupMembers ?? 0
      const count = opts?.activeMemberCount ?? 0
      if (Number.isInteger(max) && max > 0 && Number.isInteger(count) && count >= max) {
        return { ok: false, reason: 'member_cap' }
      }
      return {
        ok: true,
        membership: {
          ...current,
          status: 'active',
          role: current.role === 'owner' ? 'owner' : 'member',
          rankId:
            current.role === 'owner'
              ? current.rankId
              : opts?.recruitRankId?.trim() || null,
          updatedAt: now,
        },
      }
    }
    if (current.status === 'requested') {
      return { ok: true, membership: current }
    }
  }

  if (group.visibility === 'invite') {
    return { ok: false, reason: 'invite_only' }
  }

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const max = opts?.maxGroupMembers ?? 0
  const count = opts?.activeMemberCount ?? 0
  const atCap =
    Number.isInteger(max) && max > 0 && Number.isInteger(count) && count >= max
  if (group.visibility === 'open') {
    if (atCap) return { ok: false, reason: 'member_cap' }
    return {
      ok: true,
      membership: {
        id: current?.id ?? newId(),
        groupId: group.id,
        userId: actor,
        role: 'member',
        status: 'active',
        invitedByUserId: null,
        rankId: opts?.recruitRankId?.trim() || null,
        createdAt: current?.createdAt ?? now,
        updatedAt: now,
      },
    }
  }
  return {
    ok: true,
    membership: {
      id: current?.id ?? newId(),
      groupId: group.id,
      userId: actor,
      role: 'member',
      status: 'requested',
      invitedByUserId: null,
      rankId: null,
      createdAt: current?.createdAt ?? now,
      updatedAt: now,
    },
  }
}

/**
 * Owner / admin invite. Calls canInteract — blocked / hidden / banned refuse.
 * Unique (groupId, userId): active → already_member; invited → update row.
 */
export function decideInviteToGroup(
  group: GroupRecord | null,
  actorMembership: GroupMemberRecord | null,
  current: GroupMemberRecord | null,
  input: InviteToGroupInput,
  opts?: {
    now?: Date
    newId?: () => string
    actorRank?: import('./group-tools').GroupRankRecord | null
    staffOverride?: boolean
  },
): GroupMemberMutationResult {
  if (!group) return { ok: false, reason: 'not_found' }
  if (!groupAllowsLiveWrite(group) && !opts?.staffOverride) {
    return { ok: false, reason: 'not_found' }
  }
  const actor = input.actorUserId.trim()
  const invitee = input.inviteeUserId.trim()
  if (!actor || !invitee) return { ok: false, reason: 'invalid' }
  if (actor === invitee) return { ok: false, reason: 'self' }
  if (group.id.trim() !== input.groupId.trim()) return { ok: false, reason: 'invalid' }
  const canRecruit =
    Boolean(opts?.staffOverride) ||
    canManageGroupMembers(actorMembership) ||
    resolveGroupPermissions(actorMembership, opts?.actorRank ?? null).canRecruit
  if (!canRecruit) {
    return { ok: false, reason: 'not_admin' }
  }

  if (
    isSocialBanned(input.interact.actorBannedAt) ||
    isSocialBanned(input.interact.otherBannedAt)
  ) {
    return { ok: false, reason: 'banned' }
  }
  if (!canInteract(actor, invitee, input.interact)) {
    if (input.interact.isBlocked) return { ok: false, reason: 'blocked' }
    return { ok: false, reason: 'cannot_interact' }
  }

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())

  if (current && current.groupId === group.id && current.userId === invitee) {
    if (current.status === 'active') return { ok: false, reason: 'already_member' }
    return {
      ok: true,
      membership: {
        ...current,
        status: 'invited',
        role: current.role === 'owner' ? 'owner' : 'member',
        rankId: current.role === 'owner' ? current.rankId : null,
        invitedByUserId: actor,
        updatedAt: now,
      },
    }
  }

  return {
    ok: true,
    membership: {
      id: newId(),
      groupId: group.id,
      userId: invitee,
      role: 'member',
      status: 'invited',
      invitedByUserId: actor,
      rankId: null,
      createdAt: now,
      updatedAt: now,
    },
  }
}

/** Invitee accepts → active member. */
export function decideAcceptGroupInvite(
  group: GroupRecord | null,
  current: GroupMemberRecord | null,
  actorUserId: string,
  opts?: {
    now?: Date
    recruitRankId?: string | null
    actorBannedAt?: Date | null
    activeMemberCount?: number
    maxGroupMembers?: number
  },
): GroupMemberMutationResult {
  if (!group) return { ok: false, reason: 'not_found' }
  if (!groupAllowsLiveWrite(group)) return { ok: false, reason: 'not_found' }
  const actor = actorUserId.trim()
  if (!actor || !current || current.userId !== actor || current.groupId !== group.id) {
    return { ok: false, reason: 'not_found' }
  }
  if (isSocialBanned(opts?.actorBannedAt ?? null)) {
    return { ok: false, reason: 'banned' }
  }
  if (current.status === 'active') return { ok: false, reason: 'already_member' }
  if (current.status !== 'invited') return { ok: false, reason: 'not_invited' }
  const max = opts?.maxGroupMembers ?? 0
  const count = opts?.activeMemberCount ?? 0
  if (Number.isInteger(max) && max > 0 && Number.isInteger(count) && count >= max) {
    return { ok: false, reason: 'member_cap' }
  }
  const now = opts?.now ?? new Date()
  return {
    ok: true,
    membership: {
      ...current,
      status: 'active',
      role: 'member',
      rankId: opts?.recruitRankId?.trim() || null,
      updatedAt: now,
    },
  }
}

/**
 * Active member leaves. Owner must transfer or delete first.
 * Banned members may still leave. Staff bypass stays additive on manager tools.
 */
export function decideLeaveGroup(
  group: GroupRecord | null,
  current: GroupMemberRecord | null,
  actorUserId: string,
):
  | { ok: true; left: GroupMemberRecord }
  | { ok: false; reason: GroupRefuseReason } {
  if (!group) return { ok: false, reason: 'not_found' }
  if (!groupAllowsLiveWrite(group)) return { ok: false, reason: 'not_found' }
  const actor = actorUserId.trim()
  if (!actor) return { ok: false, reason: 'invalid' }
  if (
    !current ||
    current.userId !== actor ||
    current.groupId !== group.id ||
    current.status !== 'active'
  ) {
    return { ok: false, reason: 'not_member' }
  }
  if (current.role === 'owner' || group.ownerUserId === actor) {
    return { ok: false, reason: 'protected_member' }
  }
  return { ok: true, left: current }
}

/**
 * Invitee declines. Clears the invited row so they can be invited again.
 * Banned invitees may still decline. No invite → not_invited.
 */
export function decideDeclineGroupInvite(
  group: GroupRecord | null,
  current: GroupMemberRecord | null,
  actorUserId: string,
):
  | { ok: true; declined: GroupMemberRecord }
  | { ok: false; reason: GroupRefuseReason } {
  if (!group) return { ok: false, reason: 'not_found' }
  if (!groupAllowsLiveWrite(group)) return { ok: false, reason: 'not_found' }
  const actor = actorUserId.trim()
  if (!actor || !current || current.userId !== actor || current.groupId !== group.id) {
    return { ok: false, reason: 'not_invited' }
  }
  if (current.status === 'active') return { ok: false, reason: 'already_member' }
  if (current.status !== 'invited') return { ok: false, reason: 'not_invited' }
  return { ok: true, declined: current }
}

function actorMayReviewGroupJoinRequests(
  actorMembership: GroupMemberRecord | null | undefined,
  actorRank: GroupRankRecord | null | undefined,
  staffCanManageMembers: boolean,
): boolean {
  if (staffCanManageMembers) return true
  return resolveGroupPermissions(actorMembership, actorRank).canRecruit
}

/**
 * Owner / admin / rank with canManageMembers (or Social staff) promote a
 * requested row to active. Open-group joins stay instant via decideJoinGroup.
 */
export function decideApproveGroupJoinRequest(
  group: GroupRecord | null,
  actorMembership: GroupMemberRecord | null,
  actorRank: GroupRankRecord | null,
  targetMembership: GroupMemberRecord | null,
  input: ApproveGroupJoinInput,
  opts?: {
    now?: Date
    actorBannedAt?: Date | null
    activeMemberCount?: number
    maxGroupMembers?: number
    /** App admin / admin.social edit — additive with group ACL. */
    staffCanManageMembers?: boolean
    recruitRankId?: string | null
  },
): GroupMemberMutationResult {
  if (!group || group.id.trim() !== input.groupId.trim()) {
    return { ok: false, reason: 'not_found' }
  }
  if (!groupAllowsLiveWrite(group)) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  const target = input.targetUserId.trim()
  if (!actor || !target) return { ok: false, reason: 'invalid' }
  if (actor === target) return { ok: false, reason: 'self' }
  if (isSocialBanned(opts?.actorBannedAt ?? null)) {
    return { ok: false, reason: 'banned' }
  }
  if (
    !actorMayReviewGroupJoinRequests(
      actorMembership,
      actorRank,
      Boolean(opts?.staffCanManageMembers),
    )
  ) {
    return { ok: false, reason: 'not_allowed' }
  }
  if (
    !targetMembership ||
    targetMembership.groupId !== group.id ||
    targetMembership.userId !== target
  ) {
    return { ok: false, reason: 'not_found' }
  }
  if (targetMembership.status === 'active') {
    return { ok: false, reason: 'already_member' }
  }
  if (targetMembership.status !== 'requested') {
    return { ok: false, reason: 'not_requested' }
  }

  const max = opts?.maxGroupMembers ?? 0
  const count = opts?.activeMemberCount ?? 0
  if (Number.isInteger(max) && max > 0 && Number.isInteger(count) && count >= max) {
    return { ok: false, reason: 'member_cap' }
  }

  const now = opts?.now ?? new Date()
  return {
    ok: true,
    membership: {
      ...targetMembership,
      status: 'active',
      role: 'member',
      rankId: opts?.recruitRankId?.trim() || null,
      updatedAt: now,
    },
  }
}

/**
 * Clear a requested row so the person can ask again. Same ACL as approve.
 */
export function decideDeclineGroupJoinRequest(
  group: GroupRecord | null,
  actorMembership: GroupMemberRecord | null,
  actorRank: GroupRankRecord | null,
  targetMembership: GroupMemberRecord | null,
  input: DeclineGroupJoinInput,
  opts?: {
    actorBannedAt?: Date | null
    /** App admin / admin.social edit — additive with group ACL. */
    staffCanManageMembers?: boolean
  },
):
  | { ok: true; declined: GroupMemberRecord }
  | { ok: false; reason: GroupRefuseReason } {
  if (!group || group.id.trim() !== input.groupId.trim()) {
    return { ok: false, reason: 'not_found' }
  }
  if (!groupAllowsLiveWrite(group)) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  const target = input.targetUserId.trim()
  if (!actor || !target) return { ok: false, reason: 'invalid' }
  if (actor === target) return { ok: false, reason: 'self' }
  if (isSocialBanned(opts?.actorBannedAt ?? null)) {
    return { ok: false, reason: 'banned' }
  }
  if (
    !actorMayReviewGroupJoinRequests(
      actorMembership,
      actorRank,
      Boolean(opts?.staffCanManageMembers),
    )
  ) {
    return { ok: false, reason: 'not_allowed' }
  }
  if (
    !targetMembership ||
    targetMembership.groupId !== group.id ||
    targetMembership.userId !== target
  ) {
    return { ok: false, reason: 'not_found' }
  }
  if (targetMembership.status === 'active') {
    return { ok: false, reason: 'already_member' }
  }
  if (targetMembership.status !== 'requested') {
    return { ok: false, reason: 'not_requested' }
  }
  return { ok: true, declined: targetMembership }
}

/**
 * Wall post for a group. Author must be an active member (owner or not).
 * Audience is always `group` with this groupId.
 * Reads the stored moderation value: moderated holds; admins_only refuses members.
 */
export function createGroupWallPost(
  membership: GroupMemberRecord | null,
  input: CreateGroupWallPostInput,
  opts?: Parameters<typeof createPostRecord>[1] & {
    group?: Pick<GroupRecord, 'status' | 'moderation'> | null
    staffCanManage?: boolean
  },
): PostMutationResult {
  const groupId = input.groupId.trim()
  const author = input.authorUserId.trim()
  if (!groupId || !author) return { ok: false, reason: 'invalid' }
  if (membership && membership.groupId !== groupId) {
    return { ok: false, reason: 'invalid' }
  }
  const policy = decideGroupWallWrite(membership, opts?.group, author, {
    staffCanManage: opts?.staffCanManage,
  })
  if (!policy.ok) return { ok: false, reason: policy.reason }

  const created = createPostRecord(
    {
      ...input,
      authorUserId: author,
      audience: 'group',
      groupId,
      pageId: null,
    },
    opts,
  )
  if (!created.ok) return created
  return {
    ok: true,
    post: {
      ...created.post,
      groupHold: policy.hold,
    },
  }
}

export type SetGroupModerationInput = {
  groupId: string
  actorUserId: string
  moderation: GroupModeration | string
}

export type RenameGroupInput = {
  groupId: string
  actorUserId: string
  name: string
}

/**
 * Change wall policy. Owner, group admin, or Social staff.
 * moderated → not_moderated leaves already-held posts held.
 * any → admins_only leaves existing member posts on the wall.
 * admins_only → not_moderated or moderated lets members post again.
 */
export function decideSetGroupModeration(
  group: GroupRecord | null,
  actorMembership: GroupMemberRecord | null,
  input: SetGroupModerationInput,
  opts?: { now?: Date; staffOverride?: boolean },
): GroupMutationResult {
  if (!group) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  if (!actor || group.id.trim() !== input.groupId.trim()) {
    return { ok: false, reason: 'invalid' }
  }
  if (!groupAllowsLiveWrite(group) && !opts?.staffOverride) {
    return { ok: false, reason: 'invalid' }
  }
  const allowed =
    opts?.staffOverride === true ||
    group.ownerUserId === actor ||
    canManageGroupMembers(actorMembership)
  if (!allowed) return { ok: false, reason: 'not_allowed' }
  const raw =
    typeof input.moderation === 'string' ? input.moderation.trim() : ''
  if (!isGroupModeration(raw)) return { ok: false, reason: 'invalid_moderation' }

  const now = opts?.now ?? new Date()
  return {
    ok: true,
    group: {
      ...group,
      moderation: raw,
      updatedAt: now,
    },
  }
}

/**
 * After-create rename. Owner, group admin, or Social staff.
 * A save that keeps this row’s current name is allowed even when that name is
 * duplicated. A rename to a taken name is refused. The slug stays.
 */
export function decideRenameGroup(
  group: GroupRecord | null,
  actorMembership: GroupMemberRecord | null,
  input: RenameGroupInput,
  opts?: { now?: Date; staffOverride?: boolean; nameTaken?: boolean },
): GroupMutationResult {
  if (!group) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  if (!actor || group.id.trim() !== input.groupId.trim()) {
    return { ok: false, reason: 'invalid' }
  }
  if (!groupAllowsLiveWrite(group) && !opts?.staffOverride) {
    return { ok: false, reason: 'not_found' }
  }
  if (!opts?.staffOverride) {
    if (
      !actorMembership ||
      actorMembership.userId !== actor ||
      actorMembership.status !== 'active'
    ) {
      return { ok: false, reason: 'not_member' }
    }
    if (actorMembership.role !== 'owner' && actorMembership.role !== 'admin') {
      return { ok: false, reason: 'not_admin' }
    }
  }
  const name = input.name.trim()
  if (!name) return { ok: false, reason: 'invalid' }
  if (!groupNamesMatch(name, group.name) && opts?.nameTaken) {
    return { ok: false, reason: 'name_taken' }
  }
  const now = opts?.now ?? new Date()
  return {
    ok: true,
    group: {
      ...group,
      name,
      updatedAt: now,
    },
  }
}

/**
 * Build canViewPost.isGroupMember from a membership row for this post’s groupId.
 */
export function isGroupMemberForPost(
  postGroupId: string | null | undefined,
  membership: GroupMemberRecord | null | undefined,
): boolean {
  const groupId = postGroupId?.trim() || ''
  if (!groupId) return false
  if (!isActiveGroupMember(membership)) return false
  return membership!.groupId === groupId
}

/**
 * Persist invite then emit mail. Mail failure does not roll back the row.
 */
export async function inviteToGroupWithMail(
  persist: () => Promise<GroupMemberMutationResult> | GroupMemberMutationResult,
  emitMail: (membership: GroupMemberRecord) => Promise<void>,
): Promise<GroupMemberMutationResult> {
  const result = await persist()
  if (!result.ok) return result
  try {
    await emitMail(result.membership)
  } catch {
    // Soft-fail — the invite row must stay.
  }
  return result
}

export type GroupBag = {
  categories: Map<string, GroupCategoryRecord>
  groups: Map<string, GroupRecord>
  members: Map<string, GroupMemberRecord>
  posts: Map<string, PostRecord>
  ranks: Map<string, GroupRankRecord>
  documents: Map<string, GroupDocumentRecord>
}

function memberKey(groupId: string, userId: string): string {
  return `${groupId}\0${userId}`
}

/** In-memory groups for unit tests — same unique membership rule as the DB. */
export function createGroupMemory(opts?: {
  newId?: () => string
  now?: () => Date
  resolveMedia?: (mediaId: string) => boolean
}): {
  bag: GroupBag
  createCategory: (input: CreateGroupCategoryInput) => GroupCategoryMutationResult
  createGroup: (
    input: CreateGroupInput,
  ) =>
    | { ok: true; group: GroupRecord; ownerMembership: GroupMemberRecord }
    | { ok: false; reason: GroupRefuseReason }
  createDraft: (
    input: CreateGroupDraftInput,
    extras?: {
      emailVerified?: boolean
      canCreate?: boolean
      groupDraftsPerUser?: number
    },
  ) =>
    | { ok: true; group: GroupRecord; ownerMembership: GroupMemberRecord }
    | { ok: false; reason: GroupRefuseReason }
  updateDraft: (
    input: UpdateGroupDraftInput,
    extras?: { staffOverride?: boolean },
  ) => GroupMutationResult
  activate: (
    input: ActivateGroupInput,
    extras?: { staffOverride?: boolean },
  ) => GroupMutationResult
  listOwnDrafts: (ownerUserId: string) => GroupRecord[]
  join: (groupId: string, actorUserId: string) => GroupMemberMutationResult
  invite: (
    input: InviteToGroupInput,
  ) => GroupMemberMutationResult
  acceptInvite: (
    groupId: string,
    actorUserId: string,
    opts?: {
      actorBannedAt?: Date | null
      activeMemberCount?: number
      maxGroupMembers?: number
    },
  ) => GroupMemberMutationResult
  leave: (
    groupId: string,
    actorUserId: string,
  ) =>
    | { ok: true; left: GroupMemberRecord }
    | { ok: false; reason: GroupRefuseReason }
  declineInvite: (
    groupId: string,
    actorUserId: string,
  ) =>
    | { ok: true; declined: GroupMemberRecord }
    | { ok: false; reason: GroupRefuseReason }
  approveJoin: (
    input: ApproveGroupJoinInput,
    opts?: {
      actorBannedAt?: Date | null
      activeMemberCount?: number
      maxGroupMembers?: number
      staffCanManageMembers?: boolean
    },
  ) => GroupMemberMutationResult
  declineJoin: (
    input: DeclineGroupJoinInput,
    opts?: {
      actorBannedAt?: Date | null
      staffCanManageMembers?: boolean
    },
  ) =>
    | { ok: true; declined: GroupMemberRecord }
    | { ok: false; reason: GroupRefuseReason }
  getMembership: (groupId: string, userId: string) => GroupMemberRecord | null
  getGroup: (groupId: string) => GroupRecord | null
  getCategory: (categoryId: string) => GroupCategoryRecord | null
  getRank: (rankId: string) => GroupRankRecord | null
  wallPost: (
    input: CreateGroupWallPostInput,
    extras?: {
      staffCanManage?: boolean
      authorBannedAt?: Date | null
      blockedWords?: readonly string[]
    },
  ) => PostMutationResult
  setModeration: (
    input: SetGroupModerationInput,
    extras?: { staffOverride?: boolean },
  ) => GroupMutationResult
  rename: (
    input: RenameGroupInput,
    extras?: { staffOverride?: boolean },
  ) => GroupMutationResult
  activeMemberGroupIds: (userId: string) => Set<string>
  createRank: (input: CreateGroupRankInput) => GroupRankMutationResult
  assignRank: (input: AssignGroupRankInput) => GroupMemberToolsResult
  setMemberRole: (input: SetGroupMemberRoleInput) => GroupMemberToolsResult
  removeMember: (
    input: RemoveGroupMemberInput,
  ) =>
    | { ok: true; removed: GroupMemberRecord }
    | { ok: false; reason: GroupRefuseReason }
  addDocument: (input: AddGroupDocumentInput) => GroupDocumentMutationResult
  announcePost: (input: AnnounceGroupPostInput) => GroupAnnounceResult
  announcePostWithMail: (
    input: AnnounceGroupPostInput,
    emitMail: (post: PostRecord) => Promise<void>,
  ) => Promise<GroupAnnounceResult>
  stickyPost: (input: StickyGroupPostInput) => GroupAnnounceResult
  seedDefaultRanks: (
    input: SeedDefaultGroupRanksInput,
    extras?: { staffOverride?: boolean },
  ) =>
    | { ok: true; ranks: GroupRankRecord[]; seeded: boolean; group: GroupRecord }
    | { ok: false; reason: GroupRefuseReason }
  updateRank: (
    input: UpdateGroupRankInput,
    extras?: { staffOverride?: boolean },
  ) => GroupRankMutationResult
  listRanks: (groupId: string) => GroupRankRecord[]
  setFormDefinition: (
    input: SetGroupFormDefinitionInput,
  ) =>
    | { ok: true; group: GroupRecord }
    | { ok: false; reason: GroupRefuseReason }
  transfer: (input: TransferGroupInput) => GroupTransferResult
  deleteGroup: (input: DeleteGroupInput) => GroupDeleteResult
} {
  const bag: GroupBag = {
    categories: new Map(),
    groups: new Map(),
    members: new Map(),
    posts: new Map(),
    ranks: new Map(),
    documents: new Map(),
  }
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const now = opts?.now ?? (() => new Date())
  const resolveMedia = opts?.resolveMedia ?? (() => true)

  function getMembership(groupId: string, userId: string): GroupMemberRecord | null {
    return bag.members.get(memberKey(groupId.trim(), userId.trim())) ?? null
  }

  function getCategoryForGroup(group: GroupRecord | null): GroupCategoryRecord | null {
    if (!group) return null
    return bag.categories.get(group.categoryId) ?? null
  }

  function actorRank(membership: GroupMemberRecord | null): GroupRankRecord | null {
    if (!membership?.rankId) return null
    return bag.ranks.get(membership.rankId) ?? null
  }

  function ranksForGroup(groupId: string): GroupRankRecord[] {
    const id = groupId.trim()
    return [...bag.ranks.values()]
      .filter((row) => row.groupId === id)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
  }

  function maybeSeedAndRecruitRankId(group: GroupRecord | null): string | null {
    if (!group) return null
    const category = getCategoryForGroup(group)
    const existing = ranksForGroup(group.id)
    if (
      category &&
      (category.kind === 'team' || category.kind === 'association') &&
      existing.length === 0 &&
      !group.ranksSeededAt
    ) {
      const seeded = decideSeedDefaultGroupRanks(
        group,
        category,
        getMembership(group.id, group.ownerUserId),
        existing,
        { groupId: group.id, actorUserId: group.ownerUserId },
        { now: now(), newId },
      )
      if (seeded.ok) {
        bag.groups.set(seeded.group.id, seeded.group)
        for (const rank of seeded.ranks) bag.ranks.set(rank.id, rank)
      }
    }
    const live = bag.groups.get(group.id) ?? group
    return recruitRankIdForNewMember(
      getCategoryForGroup(live)?.kind ?? null,
      ranksForGroup(live.id),
    )
  }

  return {
    bag,
    createCategory: (input) => {
      const slug = (input.slug?.trim() || slugifyGroupLabel(input.name)).trim()
      const slugTaken = [...bag.categories.values()].some((row) => row.slug === slug)
      const decision = decideCreateGroupCategory(input, {
        now: now(),
        newId,
        slugTaken,
      })
      if (!decision.ok) return decision
      bag.categories.set(decision.category.id, decision.category)
      return decision
    },
    createGroup: (input) => {
      const slug = (input.slug?.trim() || slugifyGroupLabel(input.name)).trim()
      const slugTaken = [...bag.groups.values()].some((row) => row.slug === slug)
      const categoryExists = bag.categories.has(input.categoryId.trim())
      const nameTaken = groupNameTaken([...bag.groups.values()], input.name)
      const decision = decideCreateGroup(input, {
        now: now(),
        newId,
        categoryExists,
        slugTaken,
        nameTaken,
      })
      if (!decision.ok) return decision
      bag.groups.set(decision.group.id, decision.group)
      bag.members.set(
        memberKey(decision.ownerMembership.groupId, decision.ownerMembership.userId),
        decision.ownerMembership,
      )
      return decision
    },
    createDraft: (input, extras) => {
      const categoryExists = bag.categories.has(input.categoryId.trim())
      const draftCount = [...bag.groups.values()].filter(
        (row) => row.ownerUserId === input.ownerUserId.trim() && row.status === 'draft',
      ).length
      const nameTaken = groupNameTaken([...bag.groups.values()], input.name)
      const decision = decideCreateGroupDraft(input, {
        now: now(),
        newId,
        emailVerified: extras?.emailVerified ?? true,
        canCreate: extras?.canCreate,
        groupDraftsPerUser: extras?.groupDraftsPerUser ?? 5,
        draftCount,
        categoryExists,
        nameTaken,
      })
      if (!decision.ok) return decision
      bag.groups.set(decision.group.id, decision.group)
      bag.members.set(
        memberKey(decision.ownerMembership.groupId, decision.ownerMembership.userId),
        decision.ownerMembership,
      )
      return decision
    },
    updateDraft: (input, extras) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const nextName = input.name !== undefined ? input.name : (group?.name ?? '')
      const keepingOwn =
        group != null &&
        (input.name === undefined || groupNamesMatch(input.name, group.name))
      const nameTaken =
        input.name !== undefined && !keepingOwn
          ? groupNameTaken([...bag.groups.values()], nextName, input.groupId)
          : false
      const categoryExists =
        input.categoryId === undefined
          ? true
          : bag.categories.has(input.categoryId.trim())
      const decision = decideUpdateGroupDraft(group, input, {
        now: now(),
        staffOverride: extras?.staffOverride,
        nameTaken,
        categoryExists,
      })
      if (!decision.ok) return decision
      bag.groups.set(decision.group.id, decision.group)
      return decision
    },
    activate: (input, extras) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const category = group ? bag.categories.get(group.categoryId) ?? null : null
      const slugified = group ? slugifyGroupLabel(group.name) : ''
      const slugTaken = Boolean(
        slugified &&
          [...bag.groups.values()].some(
            (row) => row.id !== group?.id && row.slug === slugified,
          ),
      )
      const nameTaken = group
        ? groupNameTaken([...bag.groups.values()], group.name, group.id)
        : false
      const decision = decideActivateGroup(group, input, {
        now: now(),
        staffOverride: extras?.staffOverride,
        categoryKind: category?.kind ?? null,
        slugTaken,
        nameTaken,
        rankCount: group ? ranksForGroup(group.id).length : 0,
      })
      if (!decision.ok) return decision
      bag.groups.set(decision.group.id, decision.group)
      return decision
    },
    listOwnDrafts: (ownerUserId) => {
      const owner = ownerUserId.trim()
      return [...bag.groups.values()].filter(
        (row) => row.ownerUserId === owner && row.status === 'draft',
      )
    },
    join: (groupId, actorUserId) => {
      const group = bag.groups.get(groupId.trim()) ?? null
      const current = getMembership(groupId, actorUserId)
      const decision = decideJoinGroup(group, current, actorUserId, {
        now: now(),
        newId,
        recruitRankId: maybeSeedAndRecruitRankId(group),
      })
      if (!decision.ok) return decision
      bag.members.set(
        memberKey(decision.membership.groupId, decision.membership.userId),
        decision.membership,
      )
      return decision
    },
    invite: (input) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const actorMembership = getMembership(input.groupId, input.actorUserId)
      const current = getMembership(input.groupId, input.inviteeUserId)
      const decision = decideInviteToGroup(
        group,
        actorMembership,
        current,
        input,
        { now: now(), newId, actorRank: actorRank(actorMembership) },
      )
      if (!decision.ok) return decision
      bag.members.set(
        memberKey(decision.membership.groupId, decision.membership.userId),
        decision.membership,
      )
      return decision
    },
    acceptInvite: (groupId, actorUserId, opts) => {
      const group = bag.groups.get(groupId.trim()) ?? null
      const current = getMembership(groupId, actorUserId)
      const decision = decideAcceptGroupInvite(group, current, actorUserId, {
        now: now(),
        recruitRankId: maybeSeedAndRecruitRankId(group),
        actorBannedAt: opts?.actorBannedAt,
        activeMemberCount:
          opts?.activeMemberCount ??
          [...bag.members.values()].filter(
            (row) => row.groupId === groupId.trim() && row.status === 'active',
          ).length,
        maxGroupMembers: opts?.maxGroupMembers,
      })
      if (!decision.ok) return decision
      bag.members.set(
        memberKey(decision.membership.groupId, decision.membership.userId),
        decision.membership,
      )
      return decision
    },
    leave: (groupId, actorUserId) => {
      const group = bag.groups.get(groupId.trim()) ?? null
      const current = getMembership(groupId, actorUserId)
      const decision = decideLeaveGroup(group, current, actorUserId)
      if (!decision.ok) return decision
      bag.members.delete(memberKey(decision.left.groupId, decision.left.userId))
      return decision
    },
    declineInvite: (groupId, actorUserId) => {
      const group = bag.groups.get(groupId.trim()) ?? null
      const current = getMembership(groupId, actorUserId)
      const decision = decideDeclineGroupInvite(group, current, actorUserId)
      if (!decision.ok) return decision
      bag.members.delete(
        memberKey(decision.declined.groupId, decision.declined.userId),
      )
      return decision
    },
    approveJoin: (input, opts) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const actorMembership = getMembership(input.groupId, input.actorUserId)
      const decision = decideApproveGroupJoinRequest(
        group,
        actorMembership,
        actorRank(actorMembership),
        getMembership(input.groupId, input.targetUserId),
        input,
        {
          now: now(),
          actorBannedAt: opts?.actorBannedAt,
          activeMemberCount:
            opts?.activeMemberCount ??
            [...bag.members.values()].filter(
              (row) => row.groupId === input.groupId.trim() && row.status === 'active',
            ).length,
          maxGroupMembers: opts?.maxGroupMembers,
          staffCanManageMembers: opts?.staffCanManageMembers,
          recruitRankId: maybeSeedAndRecruitRankId(group),
        },
      )
      if (!decision.ok) return decision
      bag.members.set(
        memberKey(decision.membership.groupId, decision.membership.userId),
        decision.membership,
      )
      return decision
    },
    declineJoin: (input, opts) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const actorMembership = getMembership(input.groupId, input.actorUserId)
      const decision = decideDeclineGroupJoinRequest(
        group,
        actorMembership,
        actorRank(actorMembership),
        getMembership(input.groupId, input.targetUserId),
        input,
        {
          actorBannedAt: opts?.actorBannedAt,
          staffCanManageMembers: opts?.staffCanManageMembers,
        },
      )
      if (!decision.ok) return decision
      bag.members.delete(memberKey(decision.declined.groupId, decision.declined.userId))
      return decision
    },
    getMembership,
    getGroup: (groupId) => bag.groups.get(groupId.trim()) ?? null,
    getCategory: (categoryId) => bag.categories.get(categoryId.trim()) ?? null,
    getRank: (rankId) => bag.ranks.get(rankId.trim()) ?? null,
    wallPost: (input, extras) => {
      const membership = getMembership(input.groupId, input.authorUserId)
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const decision = createGroupWallPost(membership, input, {
        now: now(),
        newId,
        group,
        staffCanManage: extras?.staffCanManage,
        authorBannedAt: extras?.authorBannedAt,
        blockedWords: extras?.blockedWords,
      })
      if (!decision.ok) return decision
      bag.posts.set(decision.post.id, decision.post)
      return decision
    },
    setModeration: (input, extras) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const decision = decideSetGroupModeration(
        group,
        getMembership(input.groupId, input.actorUserId),
        input,
        { now: now(), staffOverride: extras?.staffOverride },
      )
      if (!decision.ok) return decision
      bag.groups.set(decision.group.id, decision.group)
      return decision
    },
    rename: (input, extras) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const nextName = input.name
      const keepingOwn = group != null && groupNamesMatch(nextName, group.name)
      const nameTaken =
        group && !keepingOwn
          ? groupNameTaken([...bag.groups.values()], nextName, input.groupId)
          : false
      const decision = decideRenameGroup(
        group,
        getMembership(input.groupId, input.actorUserId),
        input,
        { now: now(), staffOverride: extras?.staffOverride, nameTaken },
      )
      if (!decision.ok) return decision
      bag.groups.set(decision.group.id, decision.group)
      return decision
    },
    activeMemberGroupIds: (userId) => {
      const id = userId.trim()
      const out = new Set<string>()
      for (const row of bag.members.values()) {
        if (row.userId !== id || row.status !== 'active') continue
        const group = bag.groups.get(row.groupId)
        if (group && group.status === 'active') out.add(row.groupId)
      }
      return out
    },
    createRank: (input) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const decision = decideCreateGroupRank(
        group,
        getCategoryForGroup(group),
        getMembership(input.groupId, input.actorUserId),
        input,
        {
          now: now(),
          newId,
          rankCount: ranksForGroup(input.groupId).length,
        },
      )
      if (!decision.ok) return decision
      bag.ranks.set(decision.rank.id, decision.rank)
      return decision
    },
    assignRank: (input) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const rankId = input.rankId?.trim() || null
      const actorMembership = getMembership(input.groupId, input.actorUserId)
      const targetMembership = getMembership(input.groupId, input.targetUserId)
      const decision = decideAssignGroupRank(
        group,
        getCategoryForGroup(group),
        actorMembership,
        targetMembership,
        rankId ? (bag.ranks.get(rankId) ?? null) : null,
        input,
        {
          now: now(),
          actorRank: actorRank(actorMembership),
          targetCurrentRank: actorRank(targetMembership),
        },
      )
      if (!decision.ok) return decision
      bag.members.set(
        memberKey(decision.membership.groupId, decision.membership.userId),
        decision.membership,
      )
      return decision
    },
    setMemberRole: (input) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const decision = decideSetGroupMemberRole(
        group,
        getMembership(input.groupId, input.actorUserId),
        getMembership(input.groupId, input.targetUserId),
        input,
        { now: now() },
      )
      if (!decision.ok) return decision
      bag.members.set(
        memberKey(decision.membership.groupId, decision.membership.userId),
        decision.membership,
      )
      return decision
    },
    removeMember: (input) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const actorMembership = getMembership(input.groupId, input.actorUserId)
      const decision = decideRemoveGroupMember(
        group,
        getCategoryForGroup(group),
        actorMembership,
        actorRank(actorMembership),
        getMembership(input.groupId, input.targetUserId),
        input,
        { now: now() },
      )
      if (!decision.ok) return decision
      bag.members.delete(memberKey(decision.removed.groupId, decision.removed.userId))
      return decision
    },
    addDocument: (input) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const actorMembership = getMembership(input.groupId, input.actorUserId)
      const decision = decideAddGroupDocument(
        group,
        getCategoryForGroup(group),
        actorMembership,
        actorRank(actorMembership),
        input,
        {
          now: now(),
          newId,
          mediaExists: resolveMedia(input.mediaId),
        },
      )
      if (!decision.ok) return decision
      bag.documents.set(decision.document.id, decision.document)
      return decision
    },
    announcePost: (input) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const actorMembership = getMembership(input.groupId, input.actorUserId)
      const post = bag.posts.get(input.postId.trim()) ?? null
      const decision = decideAnnounceGroupPost(
        group,
        getCategoryForGroup(group),
        actorMembership,
        actorRank(actorMembership),
        post,
        input,
        { now: now() },
      )
      if (!decision.ok) return decision
      bag.posts.set(decision.post.id, decision.post)
      return decision
    },
    announcePostWithMail: async (input, emitMail) =>
      announceGroupPostWithMail(() => {
        const group = bag.groups.get(input.groupId.trim()) ?? null
        const actorMembership = getMembership(input.groupId, input.actorUserId)
        const post = bag.posts.get(input.postId.trim()) ?? null
        const decision = decideAnnounceGroupPost(
          group,
          getCategoryForGroup(group),
          actorMembership,
          actorRank(actorMembership),
          post,
          input,
          { now: now() },
        )
        if (!decision.ok) return decision
        bag.posts.set(decision.post.id, decision.post)
        return decision
      }, emitMail),
    stickyPost: (input) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const actorMembership = getMembership(input.groupId, input.actorUserId)
      const post = bag.posts.get(input.postId.trim()) ?? null
      const decision = decideStickyGroupPost(
        group,
        getCategoryForGroup(group),
        actorMembership,
        actorRank(actorMembership),
        post,
        input,
        { now: now() },
      )
      if (!decision.ok) return decision
      bag.posts.set(decision.post.id, decision.post)
      return decision
    },
    seedDefaultRanks: (input, extras) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const decision = decideSeedDefaultGroupRanks(
        group,
        getCategoryForGroup(group),
        getMembership(input.groupId, input.actorUserId),
        ranksForGroup(input.groupId),
        input,
        { now: now(), newId, staffOverride: extras?.staffOverride },
      )
      if (!decision.ok) return decision
      bag.groups.set(decision.group.id, decision.group)
      for (const rank of decision.ranks) bag.ranks.set(rank.id, rank)
      return decision
    },
    updateRank: (input, extras) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const decision = decideUpdateGroupRank(
        group,
        getCategoryForGroup(group),
        getMembership(input.groupId, input.actorUserId),
        bag.ranks.get(input.rankId.trim()) ?? null,
        input,
        { now: now(), staffOverride: extras?.staffOverride },
      )
      if (!decision.ok) return decision
      bag.ranks.set(decision.rank.id, decision.rank)
      return decision
    },
    listRanks: (groupId) => ranksForGroup(groupId),
    setFormDefinition: (input) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const decision = decideSetGroupFormDefinition(
        group,
        getMembership(input.groupId, input.actorUserId),
        input,
        { now: now() },
      )
      if (!decision.ok) return decision
      bag.groups.set(decision.group.id, decision.group)
      return decision
    },
    transfer: (input) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const decision = decideTransferGroup(
        group,
        getMembership(input.groupId, input.actorUserId),
        getMembership(input.groupId, input.newOwnerUserId),
        input,
        { now: now() },
      )
      if (!decision.ok) return decision
      bag.groups.set(decision.group.id, decision.group)
      bag.members.set(
        memberKey(decision.previousOwner.groupId, decision.previousOwner.userId),
        decision.previousOwner,
      )
      bag.members.set(
        memberKey(decision.newOwner.groupId, decision.newOwner.userId),
        decision.newOwner,
      )
      return decision
    },
    deleteGroup: (input) => {
      const group = bag.groups.get(input.groupId.trim()) ?? null
      const decision = decideDeleteGroup(
        group,
        getMembership(input.groupId, input.actorUserId),
        input,
      )
      if (!decision.ok) return decision
      const gid = decision.groupId
      bag.groups.delete(gid)
      for (const [key, row] of bag.members) {
        if (row.groupId === gid) bag.members.delete(key)
      }
      for (const [id, row] of bag.ranks) {
        if (row.groupId === gid) bag.ranks.delete(id)
      }
      for (const [id, row] of bag.documents) {
        if (row.groupId === gid) bag.documents.delete(id)
      }
      for (const [id, row] of bag.posts) {
        if (row.groupId === gid) bag.posts.delete(id)
      }
      return decision
    },
  }
}
