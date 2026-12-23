/**
 * product:social groups persistence — categories, membership, wall, directory.
 */

import 'server-only'

import { and, desc, eq, ilike, inArray, sql } from 'drizzle-orm'

import { db } from '@/core/db'

import {
  canManageGroupMembers,
  createGroupWallPost,
  decideAcceptGroupInvite,
  decideApproveGroupJoinRequest,
  decideActivateGroup,
  decideCreateGroup,
  decideCreateGroupCategory,
  decideCreateGroupDraft,
  decideDeclineGroupInvite,
  decideDeclineGroupJoinRequest,
  decideInviteToGroup,
  decideJoinGroup,
  decideLeaveGroup,
  decideSetGroupCover,
  decideRenameGroup,
  decideSetGroupModeration,
  decideSetGroupVerified,
  decideUpdateGroupDraft,
  groupNameTaken,
  groupNamesMatch,
  isActiveGroupMember,
  isGroupCategoryKind,
  isGroupMemberRole,
  isGroupMemberStatus,
  isGroupModeratorMembership,
  isGroupStatus,
  isGroupVisibility,
  normalizeGroupModeration,
  slugifyGroupLabel,
  type ApproveGroupJoinInput,
  type ActivateGroupInput,
  type CreateGroupCategoryInput,
  type CreateGroupDraftInput,
  type CreateGroupInput,
  type CreateGroupWallPostInput,
  type DeclineGroupJoinInput,
  type GroupCategoryMutationResult,
  type GroupCategoryRecord,
  type GroupMemberMutationResult,
  type GroupMemberRecord,
  type GroupMutationResult,
  type GroupRecord,
  type GroupRefuseReason,
  type InviteToGroupInput,
  type RenameGroupInput,
  type SetGroupModerationInput,
  type UpdateGroupDraftInput,
} from './groups'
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
  normalizeGroupRankRecord,
  recruitRankIdForNewMember,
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
  type GroupToolsRefuseReason,
  type GroupTransferResult,
  type RemoveGroupMemberInput,
  type SeedDefaultGroupRanksInput,
  type SetGroupFormDefinitionInput,
  type SetGroupMemberRoleInput,
  type StickyGroupPostInput,
  type TransferGroupInput,
  type UpdateGroupRankInput,
} from './group-tools'
import type { CanInteractContext } from './interact'
import { getMemberBannedAt } from './members-store'
import {
  toPostRecord,
  type PostMutationResult,
  type PostRecord,
} from './posts'
import type { HomeFeedCursor } from './feed'
import { createdAtIdCursorSql } from './feed-cursor-sql'
import { filterWallPostsForViewer, findPost, hydratePostsMedia } from './posts-store'
import {
  sfSocialActivities,
  sfSocialComments,
  sfSocialGroupCategories,
  sfSocialGroupDocuments,
  sfSocialGroupMembers,
  sfSocialGroupRanks,
  sfSocialGroups,
  sfSocialPostMedia,
  sfSocialPosts,
  sfSocialReactions,
  sfSocialReports,
} from '@/modules/social/schema'

type SocialDbTx = Parameters<Parameters<typeof db.transaction>[0]>[0]

function mapCategory(
  row: typeof sfSocialGroupCategories.$inferSelect,
): GroupCategoryRecord | null {
  if (!isGroupCategoryKind(row.kind)) return null
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    kind: row.kind,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mapGroup(row: typeof sfSocialGroups.$inferSelect): GroupRecord | null {
  if (!isGroupVisibility(row.visibility)) return null
  const status = isGroupStatus(row.status) ? row.status : 'active'
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    coverMediaId: row.coverMediaId,
    categoryId: row.categoryId,
    visibility: row.visibility,
    ownerUserId: row.ownerUserId,
    formDefinitionId: row.formDefinitionId,
    status,
    moderation: normalizeGroupModeration(row.moderation),
    ranksSeededAt: row.ranksSeededAt ?? null,
    verifiedAt: row.verifiedAt,
    extensions: (row.extensions ?? {}) as Record<string, unknown>,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

type GroupNameExecutor = Pick<typeof db, 'select'>

async function storeGroupNameTaken(
  name: string,
  exceptGroupId: string | null,
  tx: GroupNameExecutor = db,
): Promise<boolean> {
  try {
    const rows = await tx
      .select({ id: sfSocialGroups.id, name: sfSocialGroups.name })
      .from(sfSocialGroups)
    return groupNameTaken(rows, name, exceptGroupId)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_groups|does not exist|relation/i.test(msg)) return false
    throw error
  }
}

function mapMembership(
  row: typeof sfSocialGroupMembers.$inferSelect,
): GroupMemberRecord | null {
  if (!isGroupMemberRole(row.role) || !isGroupMemberStatus(row.status)) return null
  return {
    id: row.id,
    groupId: row.groupId,
    userId: row.userId,
    role: row.role,
    status: row.status,
    invitedByUserId: row.invitedByUserId,
    rankId: row.rankId ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mapPostRow(row: typeof sfSocialPosts.$inferSelect): PostRecord | null {
  return toPostRecord(row)
}

const DEFAULT_CATEGORIES: ReadonlyArray<{
  name: string
  slug: string
  kind: 'general' | 'team' | 'association'
}> = [
  { name: 'General', slug: 'general', kind: 'general' },
  { name: 'Team', slug: 'team', kind: 'team' },
  { name: 'Association', slug: 'association', kind: 'association' },
]

export async function findGroupCategory(
  categoryId: string,
): Promise<GroupCategoryRecord | null> {
  const id = categoryId.trim()
  if (!id) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialGroupCategories)
      .where(eq(sfSocialGroupCategories.id, id))
      .limit(1)
    const row = rows[0]
    return row ? mapCategory(row) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_categories|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

export async function listGroupCategories(): Promise<GroupCategoryRecord[]> {
  try {
    const rows = await db
      .select()
      .from(sfSocialGroupCategories)
      .orderBy(sfSocialGroupCategories.name)
    return rows.map(mapCategory).filter((row): row is GroupCategoryRecord => Boolean(row))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_categories|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

/** Ensure the three default kinds exist (by slug). Idempotent. */
export async function ensureDefaultGroupCategories(): Promise<GroupCategoryRecord[]> {
  const existing = await listGroupCategories()
  const bySlug = new Map(existing.map((row) => [row.slug, row]))
  for (const seed of DEFAULT_CATEGORIES) {
    if (bySlug.has(seed.slug)) continue
    const created = await createGroupCategory(seed)
    if (created.ok) bySlug.set(created.category.slug, created.category)
  }
  return [...bySlug.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export async function createGroupCategory(
  input: CreateGroupCategoryInput,
): Promise<GroupCategoryMutationResult> {
  const slug = (input.slug?.trim() || slugifyGroupLabel(input.name)).trim()
  let slugTaken = false
  try {
    const clash = await db
      .select({ id: sfSocialGroupCategories.id })
      .from(sfSocialGroupCategories)
      .where(eq(sfSocialGroupCategories.slug, slug))
      .limit(1)
    slugTaken = clash.length > 0
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_categories|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }

  const decision = decideCreateGroupCategory(input, { slugTaken })
  if (!decision.ok) return decision
  try {
    await db.insert(sfSocialGroupCategories).values({
      id: decision.category.id,
      name: decision.category.name,
      slug: decision.category.slug,
      kind: decision.category.kind,
      createdAt: decision.category.createdAt,
      updatedAt: decision.category.updatedAt,
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/unique|duplicate/i.test(msg)) return { ok: false, reason: 'slug_taken' }
    if (/sf_social_group_categories|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function findGroup(groupId: string): Promise<GroupRecord | null> {
  const id = groupId.trim()
  if (!id) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialGroups)
      .where(eq(sfSocialGroups.id, id))
      .limit(1)
    const row = rows[0]
    return row ? mapGroup(row) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_groups|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

export async function findGroupBySlug(slug: string): Promise<GroupRecord | null> {
  const key = slug.trim().toLowerCase()
  if (!key) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialGroups)
      .where(eq(sfSocialGroups.slug, key))
      .limit(1)
    const row = rows[0]
    return row ? mapGroup(row) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_groups|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

export async function findGroupMembership(
  groupId: string,
  userId: string,
): Promise<GroupMemberRecord | null> {
  const g = groupId.trim()
  const u = userId.trim()
  if (!g || !u) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialGroupMembers)
      .where(
        and(eq(sfSocialGroupMembers.groupId, g), eq(sfSocialGroupMembers.userId, u)),
      )
      .limit(1)
    const row = rows[0]
    return row ? mapMembership(row) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

/** Active group ids for canViewPost / home-feed membership sets. */
export async function listActiveMemberGroupIds(userId: string): Promise<string[]> {
  const self = userId.trim()
  if (!self) return []
  try {
    const rows = await db
      .select({ groupId: sfSocialGroupMembers.groupId })
      .from(sfSocialGroupMembers)
      .innerJoin(
        sfSocialGroups,
        eq(sfSocialGroups.id, sfSocialGroupMembers.groupId),
      )
      .where(
        and(
          eq(sfSocialGroupMembers.userId, self),
          eq(sfSocialGroupMembers.status, 'active'),
          eq(sfSocialGroups.status, 'active'),
        ),
      )
    return rows.map((row) => row.groupId).filter(Boolean)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

export async function isUserActiveGroupMember(input: {
  userId: string
  groupId: string
}): Promise<boolean> {
  const userId = input.userId
  const groupId = input.groupId
  const [membership, group] = await Promise.all([
    findGroupMembership(groupId, userId),
    findGroup(groupId),
  ])
  if (!group || group.status !== 'active') return false
  return isActiveGroupMember(membership)
}

/** Group ids where this member is owner, admin, or a Moderate-group rank. */
export async function listModeratorGroupIds(userId: string): Promise<string[]> {
  const self = userId.trim()
  if (!self) return []
  try {
    const rows = await db
      .select({
        groupId: sfSocialGroupMembers.groupId,
        role: sfSocialGroupMembers.role,
        status: sfSocialGroupMembers.status,
        rankId: sfSocialGroupMembers.rankId,
      })
      .from(sfSocialGroupMembers)
      .innerJoin(
        sfSocialGroups,
        eq(sfSocialGroups.id, sfSocialGroupMembers.groupId),
      )
      .where(
        and(
          eq(sfSocialGroupMembers.userId, self),
          eq(sfSocialGroupMembers.status, 'active'),
          eq(sfSocialGroups.status, 'active'),
        ),
      )
    const rankIds = [
      ...new Set(rows.map((row) => row.rankId?.trim() || '').filter(Boolean)),
    ]
    const ranks =
      rankIds.length === 0
        ? []
        : await db
            .select()
            .from(sfSocialGroupRanks)
            .where(inArray(sfSocialGroupRanks.id, rankIds))
    const rankById = new Map(ranks.map((row) => [row.id, mapRank(row)]))
    return rows
      .filter((row) =>
        isGroupModeratorMembership(
          {
            id: '',
            groupId: row.groupId,
            userId: self,
            role: isGroupMemberRole(row.role) ? row.role : 'member',
            status: 'active',
            invitedByUserId: null,
            rankId: row.rankId ?? null,
            createdAt: new Date(0),
            updatedAt: new Date(0),
          },
          row.rankId ? (rankById.get(row.rankId) ?? null) : null,
        ),
      )
      .map((row) => row.groupId)
      .filter(Boolean)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|sf_social_group_ranks|does not exist|relation/i.test(msg)) {
      return []
    }
    throw error
  }
}

export async function isUserGroupModerator(
  userId: string,
  groupId: string,
): Promise<boolean> {
  const membership = await findGroupMembership(groupId, userId)
  const rank = membership?.rankId ? await findGroupRank(membership.rankId) : null
  return isGroupModeratorMembership(membership, rank)
}

export async function setGroupModeration(
  input: SetGroupModerationInput,
  extras?: { staffOverride?: boolean },
): Promise<GroupMutationResult> {
  const [group, actorMembership] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
  ])
  const decision = decideSetGroupModeration(group, actorMembership, input, {
    staffOverride: extras?.staffOverride,
  })
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialGroups)
      .set({
        moderation: decision.group.moderation,
        updatedAt: decision.group.updatedAt,
      })
      .where(eq(sfSocialGroups.id, decision.group.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_groups|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function renameGroup(
  input: RenameGroupInput,
  extras?: { staffOverride?: boolean },
): Promise<GroupMutationResult> {
  const group = await findGroup(input.groupId)
  const nextName = input.name
  const keepingOwn =
    group != null && groupNamesMatch(nextName, group.name)
  const [actorMembership, nameTaken] = await Promise.all([
    findGroupMembership(input.groupId, input.actorUserId),
    group && !keepingOwn
      ? storeGroupNameTaken(nextName, input.groupId)
      : Promise.resolve(false),
  ])
  const decision = decideRenameGroup(group, actorMembership, input, {
    staffOverride: extras?.staffOverride,
    nameTaken,
  })
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialGroups)
      .set({
        name: decision.group.name,
        updatedAt: decision.group.updatedAt,
      })
      .where(eq(sfSocialGroups.id, decision.group.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_groups|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function createGroup(
  input: CreateGroupInput,
  extras?: { canCreate?: boolean },
): Promise<
  | { ok: true; group: GroupRecord; ownerMembership: GroupMemberRecord }
  | { ok: false; reason: GroupRefuseReason }
> {
  const slug = (input.slug?.trim() || slugifyGroupLabel(input.name)).trim().toLowerCase()
  const { loadSocialModuleSettings } = await import('./settings')
  const [category, slugClash, ownerBannedAt, pack, nameTaken] = await Promise.all([
    findGroupCategory(input.categoryId),
    (async () => {
      try {
        const rows = await db
          .select({ id: sfSocialGroups.id })
          .from(sfSocialGroups)
          .where(eq(sfSocialGroups.slug, slug))
          .limit(1)
        return rows.length > 0
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error)
        if (/sf_social_groups|does not exist|relation/i.test(msg)) return false
        throw error
      }
    })(),
    getMemberBannedAt(input.ownerUserId),
    loadSocialModuleSettings(),
    storeGroupNameTaken(input.name, null),
  ])

  const decision = decideCreateGroup(
    { ...input, slug },
    {
      categoryExists: Boolean(category),
      slugTaken: slugClash,
      ownerBannedAt,
      allowGroups: pack.settings.allowGroups,
      canCreate: extras?.canCreate,
      groupsNeedApproval: pack.settings.groupsNeedApproval,
      defaultJoinRule: pack.settings.defaultGroupJoinRule,
      allowGroupJoinForm: pack.settings.allowGroupJoinForm,
      nameTaken,
    },
  )
  if (!decision.ok) return decision

  try {
    await db.transaction(async (tx) => {
      await tx.insert(sfSocialGroups).values({
        id: decision.group.id,
        name: decision.group.name,
        slug: decision.group.slug,
        description: decision.group.description,
        coverMediaId: decision.group.coverMediaId,
        categoryId: decision.group.categoryId,
        visibility: decision.group.visibility,
        ownerUserId: decision.group.ownerUserId,
        formDefinitionId: decision.group.formDefinitionId,
        status: decision.group.status,
        moderation: decision.group.moderation,
        verifiedAt: decision.group.verifiedAt,
        extensions: decision.group.extensions,
        createdAt: decision.group.createdAt,
        updatedAt: decision.group.updatedAt,
      })
      await tx.insert(sfSocialGroupMembers).values({
        id: decision.ownerMembership.id,
        groupId: decision.ownerMembership.groupId,
        userId: decision.ownerMembership.userId,
        role: decision.ownerMembership.role,
        status: decision.ownerMembership.status,
        invitedByUserId: decision.ownerMembership.invitedByUserId,
        rankId: decision.ownerMembership.rankId,
        createdAt: decision.ownerMembership.createdAt,
        updatedAt: decision.ownerMembership.updatedAt,
      })
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/unique|duplicate/i.test(msg)) return { ok: false, reason: 'slug_taken' }
    if (/sf_social_groups|sf_social_group_members|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/**
 * Create a group draft. Cap check + insert run in one transaction.
 * Join-form id is not written. Staff do not skip the draft cap.
 */
export async function createGroupDraft(
  input: CreateGroupDraftInput,
  extras?: {
    emailVerified?: boolean
    canCreate?: boolean
  },
): Promise<
  | { ok: true; group: GroupRecord; ownerMembership: GroupMemberRecord }
  | { ok: false; reason: GroupRefuseReason }
> {
  const { loadSocialModuleSettings } = await import('./settings')
  const [ownerBannedAt, pack, category] = await Promise.all([
    getMemberBannedAt(input.ownerUserId),
    loadSocialModuleSettings(),
    findGroupCategory(input.categoryId),
  ])

  try {
    return await db.transaction(async (tx) => {
      const draftRows = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(sfSocialGroups)
        .where(
          and(
            eq(sfSocialGroups.ownerUserId, input.ownerUserId.trim()),
            eq(sfSocialGroups.status, 'draft'),
          ),
        )
      const draftCount = Number(draftRows[0]?.count) || 0
      const nameTaken = await storeGroupNameTaken(input.name ?? '', null, tx)
      const decision = decideCreateGroupDraft(input, {
        ownerBannedAt,
        emailVerified: extras?.emailVerified,
        allowGroups: pack.settings.allowGroups,
        canCreate: extras?.canCreate,
        groupsNeedApproval: pack.settings.groupsNeedApproval,
        defaultJoinRule: pack.settings.defaultGroupJoinRule,
        draftCount,
        groupDraftsPerUser: pack.settings.groupDraftsPerUser,
        categoryExists: Boolean(category),
        nameTaken,
      })
      if (!decision.ok) return decision

      await tx.insert(sfSocialGroups).values({
        id: decision.group.id,
        name: decision.group.name,
        slug: decision.group.slug,
        description: decision.group.description,
        coverMediaId: decision.group.coverMediaId,
        categoryId: decision.group.categoryId,
        visibility: decision.group.visibility,
        ownerUserId: decision.group.ownerUserId,
        formDefinitionId: null,
        status: decision.group.status,
        moderation: decision.group.moderation,
        verifiedAt: decision.group.verifiedAt,
        extensions: decision.group.extensions,
        createdAt: decision.group.createdAt,
        updatedAt: decision.group.updatedAt,
      })
      await tx.insert(sfSocialGroupMembers).values({
        id: decision.ownerMembership.id,
        groupId: decision.ownerMembership.groupId,
        userId: decision.ownerMembership.userId,
        role: decision.ownerMembership.role,
        status: decision.ownerMembership.status,
        invitedByUserId: decision.ownerMembership.invitedByUserId,
        rankId: decision.ownerMembership.rankId,
        createdAt: decision.ownerMembership.createdAt,
        updatedAt: decision.ownerMembership.updatedAt,
      })
      return decision
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group|unique|duplicate|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
}

/** Owner or Social staff update draft fields. */
export async function updateGroupDraft(
  input: UpdateGroupDraftInput,
  extras?: { staffOverride?: boolean },
): Promise<GroupMutationResult> {
  const group = await findGroup(input.groupId)
  const nextName = input.name !== undefined ? input.name : (group?.name ?? '')
  const keepingOwn =
    group != null &&
    (input.name === undefined || groupNamesMatch(input.name, group.name))
  const nameTaken =
    input.name !== undefined && !keepingOwn
      ? await storeGroupNameTaken(nextName, input.groupId)
      : false
  const categoryExists =
    input.categoryId === undefined
      ? true
      : Boolean(await findGroupCategory(input.categoryId))
  const decision = decideUpdateGroupDraft(group, input, {
    staffOverride: extras?.staffOverride,
    nameTaken,
    categoryExists,
  })
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialGroups)
      .set({
        categoryId: decision.group.categoryId,
        name: decision.group.name,
        description: decision.group.description,
        coverMediaId: decision.group.coverMediaId,
        visibility: decision.group.visibility,
        formDefinitionId: null,
        updatedAt: decision.group.updatedAt,
      })
      .where(eq(sfSocialGroups.id, decision.group.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_groups|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/** Activate a general draft. Team / association stay draft until G3. */
export async function activateGroup(
  input: ActivateGroupInput,
  extras?: { staffOverride?: boolean },
): Promise<GroupMutationResult> {
  const group = await findGroup(input.groupId)
  const category = group ? await findGroupCategory(group.categoryId) : null
  const slugified = group ? slugifyGroupLabel(group.name) : ''
  let slugTaken = false
  if (slugified && group) {
    try {
      const rows = await db
        .select({ id: sfSocialGroups.id })
        .from(sfSocialGroups)
        .where(eq(sfSocialGroups.slug, slugified))
        .limit(1)
      slugTaken = Boolean(rows[0] && rows[0].id !== group.id)
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      if (!/sf_social_groups|does not exist|relation/i.test(msg)) throw error
    }
  }
  const nameTaken = group
    ? await storeGroupNameTaken(group.name, group.id)
    : false
  const ranks = group ? await listGroupRanks(group.id) : []
  const decision = decideActivateGroup(group, input, {
    staffOverride: extras?.staffOverride,
    categoryKind: category?.kind ?? null,
    slugTaken,
    nameTaken,
    rankCount: ranks.length,
  })
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialGroups)
      .set({
        slug: decision.group.slug,
        status: decision.group.status,
        updatedAt: decision.group.updatedAt,
      })
      .where(eq(sfSocialGroups.id, decision.group.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/unique|duplicate/i.test(msg)) {
      // Slug race: keep the group id.
      try {
        await db
          .update(sfSocialGroups)
          .set({
            slug: decision.group.id,
            status: 'active',
            updatedAt: decision.group.updatedAt,
          })
          .where(eq(sfSocialGroups.id, decision.group.id))
        return {
          ok: true,
          group: { ...decision.group, slug: decision.group.id },
        }
      } catch {
        return { ok: false, reason: 'slug_taken' }
      }
    }
    if (/sf_social_groups|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/** List drafts owned by this member. */
export async function listOwnGroupDrafts(
  ownerUserId: string,
): Promise<GroupRecord[]> {
  const owner = ownerUserId.trim()
  if (!owner) return []
  try {
    const rows = await db
      .select()
      .from(sfSocialGroups)
      .where(
        and(eq(sfSocialGroups.ownerUserId, owner), eq(sfSocialGroups.status, 'draft')),
      )
      .orderBy(desc(sfSocialGroups.updatedAt))
    return rows.map(mapGroup).filter((row): row is GroupRecord => Boolean(row))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_groups|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

async function upsertMembership(
  membership: GroupMemberRecord,
): Promise<void> {
  await db
    .insert(sfSocialGroupMembers)
    .values({
      id: membership.id,
      groupId: membership.groupId,
      userId: membership.userId,
      role: membership.role,
      status: membership.status,
      invitedByUserId: membership.invitedByUserId,
      rankId: membership.rankId,
      createdAt: membership.createdAt,
      updatedAt: membership.updatedAt,
    })
    .onConflictDoUpdate({
      target: [sfSocialGroupMembers.groupId, sfSocialGroupMembers.userId],
      set: {
        role: membership.role,
        status: membership.status,
        invitedByUserId: membership.invitedByUserId,
        rankId: membership.rankId,
        updatedAt: membership.updatedAt,
      },
    })
}

export async function joinGroup(
  groupId: string,
  actorUserId: string,
): Promise<GroupMemberMutationResult> {
  const { loadSocialModuleSettings } = await import('./settings')
  const [group, current, actorBannedAt, pack, activeMemberCount] = await Promise.all([
    findGroup(groupId),
    findGroupMembership(groupId, actorUserId),
    getMemberBannedAt(actorUserId),
    loadSocialModuleSettings(),
    countActiveGroupMembers(groupId),
  ])
  const recruitRankId = await recruitRankIdForGroup(group)
  const decision = decideJoinGroup(group, current, actorUserId, {
    actorBannedAt,
    allowGroups: pack.settings.allowGroups,
    maxGroupMembers: pack.settings.maxGroupMembers,
    activeMemberCount,
    recruitRankId,
  })
  if (!decision.ok) return decision
  try {
    await upsertMembership(decision.membership)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/** Approve a closed-group join request (owner / admin / manage-members rank / staff). */
export async function approveGroupJoinRequest(
  input: ApproveGroupJoinInput,
  opts?: { staffCanManageMembers?: boolean },
): Promise<GroupMemberMutationResult> {
  const { loadSocialModuleSettings } = await import('./settings')
  const [group, actorMembership, targetMembership, actorBannedAt, pack, activeMemberCount] =
    await Promise.all([
      findGroup(input.groupId),
      findGroupMembership(input.groupId, input.actorUserId),
      findGroupMembership(input.groupId, input.targetUserId),
      getMemberBannedAt(input.actorUserId),
      loadSocialModuleSettings(),
      countActiveGroupMembers(input.groupId),
    ])
  const actorRank = await loadActorRank(actorMembership)
  const decision = decideApproveGroupJoinRequest(
    group,
    actorMembership,
    actorRank,
    targetMembership,
    input,
    {
      actorBannedAt,
      activeMemberCount,
      maxGroupMembers: pack.settings.maxGroupMembers,
      staffCanManageMembers: opts?.staffCanManageMembers,
      recruitRankId: await recruitRankIdForGroup(group),
    },
  )
  if (!decision.ok) return decision
  try {
    await upsertMembership(decision.membership)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/** Decline a closed-group join request — deletes the row so they can ask again. */
export async function declineGroupJoinRequest(
  input: DeclineGroupJoinInput,
  opts?: { staffCanManageMembers?: boolean },
): Promise<
  | { ok: true; declined: GroupMemberRecord }
  | { ok: false; reason: GroupRefuseReason }
> {
  const [group, actorMembership, targetMembership, actorBannedAt] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
    findGroupMembership(input.groupId, input.targetUserId),
    getMemberBannedAt(input.actorUserId),
  ])
  const actorRank = await loadActorRank(actorMembership)
  const decision = decideDeclineGroupJoinRequest(
    group,
    actorMembership,
    actorRank,
    targetMembership,
    input,
    {
      actorBannedAt,
      staffCanManageMembers: opts?.staffCanManageMembers,
    },
  )
  if (!decision.ok) return decision
  try {
    await db
      .delete(sfSocialGroupMembers)
      .where(eq(sfSocialGroupMembers.id, decision.declined.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/** Staff verify / clear verifiedAt (admin groups list). */
export async function setGroupVerified(
  groupId: string,
  verified: boolean,
): Promise<GroupMutationResult> {
  const group = await findGroup(groupId)
  const decision = decideSetGroupVerified(group, verified)
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialGroups)
      .set({
        verifiedAt: decision.group.verifiedAt,
        updatedAt: decision.group.updatedAt,
      })
      .where(eq(sfSocialGroups.id, decision.group.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_groups|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function inviteToGroup(
  input: InviteToGroupInput,
  opts?: { staffOverride?: boolean },
): Promise<GroupMemberMutationResult> {
  const [group, actorMembership, current] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
    findGroupMembership(input.groupId, input.inviteeUserId),
  ])
  const actorRank = await loadActorRank(actorMembership)
  const decision = decideInviteToGroup(group, actorMembership, current, input, {
    actorRank,
    staffOverride: opts?.staffOverride,
  })
  if (!decision.ok) return decision
  try {
    await upsertMembership(decision.membership)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

async function loadInteractContext(
  actorUserId: string,
  otherUserId: string,
): Promise<CanInteractContext> {
  const { areBlocked } = await import('./friends-store')
  const { getMemberBannedAt, isMemberAccountHidden } = await import('./members-store')
  const actor = actorUserId.trim()
  const other = otherUserId.trim()
  const [isBlocked, actorBannedAt, otherBannedAt, actorHidden, otherHidden] =
    await Promise.all([
      actor && other && actor !== other ? areBlocked(actor, other) : Promise.resolve(false),
      getMemberBannedAt(actor),
      getMemberBannedAt(other),
      isMemberAccountHidden(actor),
      isMemberAccountHidden(other),
    ])
  return {
    isBlocked,
    actorHidden,
    otherHidden,
    actorBannedAt,
    otherBannedAt,
  }
}

/**
 * Invite then emit `product:social/group.invited`.
 * Resolves canInteract facts. Mail failure does not roll back.
 */
export async function inviteToGroupNotifying(
  input: { groupId: string; actorUserId: string; inviteeUserId: string },
  opts?: { inviteeEmail?: string; staffOverride?: boolean },
): Promise<GroupMemberMutationResult> {
  const { inviteToGroupWithMail } = await import('./groups')
  const { emitGroupInvitedEmail } = await import('./email')
  const interact = await loadInteractContext(input.actorUserId, input.inviteeUserId)
  const full: InviteToGroupInput = { ...input, interact }
  return inviteToGroupWithMail(
    () => inviteToGroup(full, { staffOverride: opts?.staffOverride }),
    async (membership) => {
      await emitGroupInvitedEmail({
        groupId: membership.groupId,
        membershipId: membership.id,
        inviterUserId: input.actorUserId,
        inviteeUserId: membership.userId,
        inviteeEmail: opts?.inviteeEmail,
      })
    },
  )
}

export async function acceptGroupInvite(
  groupId: string,
  actorUserId: string,
): Promise<GroupMemberMutationResult> {
  const { loadSocialModuleSettings } = await import('./settings')
  const [group, current, actorBannedAt, pack, activeMemberCount] = await Promise.all([
    findGroup(groupId),
    findGroupMembership(groupId, actorUserId),
    getMemberBannedAt(actorUserId),
    loadSocialModuleSettings(),
    countActiveGroupMembers(groupId),
  ])
  const decision = decideAcceptGroupInvite(group, current, actorUserId, {
    recruitRankId: await recruitRankIdForGroup(group),
    actorBannedAt,
    activeMemberCount,
    maxGroupMembers: pack.settings.maxGroupMembers,
  })
  if (!decision.ok) return decision
  try {
    await upsertMembership(decision.membership)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/** Active member leaves. Owner must transfer or delete first. Banned members may still leave. */
export async function leaveGroup(
  groupId: string,
  actorUserId: string,
): Promise<
  | { ok: true; left: GroupMemberRecord }
  | { ok: false; reason: GroupRefuseReason }
> {
  const [group, current] = await Promise.all([
    findGroup(groupId),
    findGroupMembership(groupId, actorUserId),
  ])
  const decision = decideLeaveGroup(group, current, actorUserId)
  if (!decision.ok) return decision
  try {
    await db
      .delete(sfSocialGroupMembers)
      .where(eq(sfSocialGroupMembers.id, decision.left.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/** Invitee declines — deletes the invited row so they can be invited again. */
export async function declineGroupInvite(
  groupId: string,
  actorUserId: string,
): Promise<
  | { ok: true; declined: GroupMemberRecord }
  | { ok: false; reason: GroupRefuseReason }
> {
  const [group, current] = await Promise.all([
    findGroup(groupId),
    findGroupMembership(groupId, actorUserId),
  ])
  const decision = decideDeclineGroupInvite(group, current, actorUserId)
  if (!decision.ok) return decision
  try {
    await db
      .delete(sfSocialGroupMembers)
      .where(eq(sfSocialGroupMembers.id, decision.declined.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/** Apply stored wall policy to a group-audience post created outside the wall composer. */
export async function applyGroupWallPolicyForPost(
  post: PostRecord,
): Promise<PostMutationResult> {
  if (post.audience !== 'group' || !post.groupId) return { ok: true, post }
  const [membership, group, staffCanManage] = await Promise.all([
    findGroupMembership(post.groupId, post.authorUserId),
    findGroup(post.groupId),
    (await import('./staff-grant')).viewerMayModerateSocialContent(
      post.authorUserId,
    ),
  ])
  const { decideGroupWallWrite } = await import('./groups')
  const policy = decideGroupWallWrite(membership, group, post.authorUserId, {
    staffCanManage,
  })
  if (!policy.ok) return { ok: false, reason: policy.reason }
  return { ok: true, post: { ...post, groupHold: policy.hold } }
}

export async function createGroupWallPostInDb(
  input: CreateGroupWallPostInput,
): Promise<PostMutationResult> {
  const [membership, group] = await Promise.all([
    findGroupMembership(input.groupId, input.authorUserId),
    findGroup(input.groupId),
  ])
  const authorBannedAt = await getMemberBannedAt(input.authorUserId)
  const { loadSocialModuleSettings } = await import('./settings')
  const { isComposerPostKindEnabled } = await import('./pack-settings')
  const pack = await loadSocialModuleSettings()
  const staffCanManage = await (
    await import('./staff-grant')
  ).viewerMayModerateSocialContent(input.authorUserId)
  const decision = createGroupWallPost(membership, input, {
    authorBannedAt,
    isKindEnabled: (kind) => isComposerPostKindEnabled(kind, pack.settings),
    holdForStaffReview: pack.settings.holdNewPostsForReview,
    blockedWords: pack.settings.blockedWords,
    group,
    staffCanManage,
  })
  if (!decision.ok) return decision

  try {
    await db.insert(sfSocialPosts).values({
      id: decision.post.id,
      authorUserId: decision.post.authorUserId,
      body: decision.post.body,
      kind: decision.post.kind,
      audience: decision.post.audience,
      groupId: decision.post.groupId,
      pageId: decision.post.pageId,
      staffHidden: decision.post.staffHidden,
      pendingReview: decision.post.pendingReview,
      groupHold: decision.post.groupHold,
      groupModeratorHidden: decision.post.groupModeratorHidden,
      isAnnouncement: decision.post.isAnnouncement,
      isSticky: decision.post.isSticky,
      editedAt: decision.post.editedAt,
      extensions: decision.post.extensions,
      createdAt: decision.post.createdAt,
      updatedAt: decision.post.updatedAt,
    })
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
      decision.post.id,
      decision.post.authorUserId,
      decision.post.body,
    )
  } catch {
    // Soft-fail — post row stays; tags/mentions can be repaired on edit.
  }
  return decision
}

export type GroupDirectoryItem = {
  group: GroupRecord
  category: GroupCategoryRecord | null
  memberCount: number
}

/** Directory `/feed/groups` — optional category filter and name query. */
export async function listGroupsDirectory(opts?: {
  categoryId?: string | null
  q?: string
  limit?: number
  cursor?: HomeFeedCursor | null
}): Promise<GroupDirectoryItem[]> {
  const limit = Math.min(Math.max(1, Math.floor(opts?.limit ?? 50)), 100)
  const categoryId = opts?.categoryId?.trim() || null
  const q = (opts?.q ?? '').trim().slice(0, 100)
  const conditions = [eq(sfSocialGroups.status, 'active')]
  if (categoryId) conditions.push(eq(sfSocialGroups.categoryId, categoryId))
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`
    conditions.push(ilike(sfSocialGroups.name, like))
  }
  const cursorSql = createdAtIdCursorSql(
    sfSocialGroups.createdAt,
    sfSocialGroups.id,
    opts?.cursor,
  )
  if (cursorSql) conditions.push(cursorSql)
  try {
    await ensureDefaultGroupCategories()
    const rows = await db
      .select()
      .from(sfSocialGroups)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(sfSocialGroups.createdAt), desc(sfSocialGroups.id))
      .limit(limit)

    const groups = rows.map(mapGroup).filter((row): row is GroupRecord => Boolean(row))
    if (groups.length === 0) return []

    const categoryIds = [...new Set(groups.map((g) => g.categoryId))]
    const groupIds = groups.map((g) => g.id)
    const [categories, counts] = await Promise.all([
      db
        .select()
        .from(sfSocialGroupCategories)
        .where(inArray(sfSocialGroupCategories.id, categoryIds)),
      db
        .select({
          groupId: sfSocialGroupMembers.groupId,
          count: sql<number>`count(*)::int`,
        })
        .from(sfSocialGroupMembers)
        .where(
          and(
            inArray(sfSocialGroupMembers.groupId, groupIds),
            eq(sfSocialGroupMembers.status, 'active'),
          ),
        )
        .groupBy(sfSocialGroupMembers.groupId),
    ])
    const categoryById = new Map(
      categories
        .map(mapCategory)
        .filter((row): row is GroupCategoryRecord => Boolean(row))
        .map((row) => [row.id, row]),
    )
    const countById = new Map(counts.map((row) => [row.groupId, Number(row.count) || 0]))
    return groups.map((group) => ({
      group,
      category: categoryById.get(group.categoryId) ?? null,
      memberCount: countById.get(group.id) ?? 0,
    }))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_groups|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

export type SocialGroupListItem = {
  groupId: string
  name: string
  slug: string
  memberCount: number
  coverMediaId: string | null
  ownerUserId: string
}

function toSocialGroupListItem(
  group: GroupRecord,
  memberCount: number,
): SocialGroupListItem {
  return {
    groupId: group.id,
    name: group.name,
    slug: group.slug,
    memberCount,
    coverMediaId: group.coverMediaId,
    ownerUserId: group.ownerUserId,
  }
}

async function memberCountsForGroups(
  groupIds: string[],
): Promise<Map<string, number>> {
  if (groupIds.length === 0) return new Map()
  const counts = await db
    .select({
      groupId: sfSocialGroupMembers.groupId,
      count: sql<number>`count(*)::int`,
    })
    .from(sfSocialGroupMembers)
    .where(
      and(
        inArray(sfSocialGroupMembers.groupId, groupIds),
        eq(sfSocialGroupMembers.status, 'active'),
      ),
    )
    .groupBy(sfSocialGroupMembers.groupId)
  return new Map(counts.map((row) => [row.groupId, Number(row.count) || 0]))
}

/** Groups the viewer actively belongs to (social-groups particle). */
export async function listMyGroups(
  userId: string,
  limit = 20,
): Promise<SocialGroupListItem[]> {
  const self = userId.trim()
  if (!self) return []
  const capped = Math.min(Math.max(1, Math.floor(limit)), 100)
  try {
    const memberships = await db
      .select()
      .from(sfSocialGroupMembers)
      .where(
        and(
          eq(sfSocialGroupMembers.userId, self),
          eq(sfSocialGroupMembers.status, 'active'),
        ),
      )
      .orderBy(desc(sfSocialGroupMembers.updatedAt))
      .limit(capped)
    if (memberships.length === 0) return []
    const groupIds = memberships.map((row) => row.groupId)
    const groups = await db
      .select()
      .from(sfSocialGroups)
      .where(inArray(sfSocialGroups.id, groupIds))
    const byId = new Map(
      groups
        .map(mapGroup)
        .filter((row): row is GroupRecord => row !== null && row.status === 'active')
        .map((row) => [row.id, row]),
    )
    const countById = await memberCountsForGroups(groupIds)
    const out: SocialGroupListItem[] = []
    for (const membership of memberships) {
      const group = byId.get(membership.groupId)
      if (!group) continue
      out.push(toSocialGroupListItem(group, countById.get(group.id) ?? 0))
    }
    return out
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

/** Selected groups by id (social-groups particle source=groups). */
export async function listGroupsByIds(
  groupIds: readonly string[],
  limit = 20,
): Promise<SocialGroupListItem[]> {
  const ids = [...new Set(groupIds.map((id) => id.trim()).filter(Boolean))]
  if (ids.length === 0) return []
  const capped = Math.min(Math.max(1, Math.floor(limit)), 100)
  const slice = ids.slice(0, capped)
  try {
    const groups = await db
      .select()
      .from(sfSocialGroups)
      .where(inArray(sfSocialGroups.id, slice))
    const byId = new Map(
      groups
        .map(mapGroup)
        .filter((row): row is GroupRecord => row !== null && row.status === 'active')
        .map((row) => [row.id, row]),
    )
    const countById = await memberCountsForGroups(slice)
    const out: SocialGroupListItem[] = []
    for (const id of slice) {
      const group = byId.get(id)
      if (!group) continue
      out.push(toSocialGroupListItem(group, countById.get(group.id) ?? 0))
    }
    return out
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

/** Directory rows shaped for the social-groups particle (source=all). */
export async function listGroupsForParticle(
  limit = 20,
): Promise<SocialGroupListItem[]> {
  const directory = await listGroupsDirectory({ limit })
  return directory.map((row) =>
    toSocialGroupListItem(row.group, row.memberCount),
  )
}

/** Groups this member owns (personal composer group choice). */
export async function listOwnedGroups(userId: string): Promise<GroupRecord[]> {
  const self = userId.trim()
  if (!self) return []
  try {
    const rows = await db
      .select()
      .from(sfSocialGroups)
      .where(
        and(
          eq(sfSocialGroups.ownerUserId, self),
          eq(sfSocialGroups.status, 'active'),
        ),
      )
      .orderBy(sfSocialGroups.name)
    return rows.map(mapGroup).filter((row): row is GroupRecord => Boolean(row))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_groups|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

type GroupWallCursor = HomeFeedCursor & {
  isAnnouncement: boolean
  isSticky: boolean
}

async function resolveGroupWallCursor(
  cursor: HomeFeedCursor | null | undefined,
): Promise<GroupWallCursor | null> {
  const id = cursor?.id.trim() ?? ''
  if (!cursor || !id || Number.isNaN(cursor.createdAt.getTime())) return null
  const post = await findPost(id)
  if (post) {
    return {
      createdAt: post.createdAt,
      id: post.id,
      isAnnouncement: post.isAnnouncement,
      isSticky: post.isSticky,
    }
  }
  return {
    createdAt: cursor.createdAt,
    id,
    isAnnouncement: false,
    isSticky: false,
  }
}

function groupWallCursorSql(cursor: GroupWallCursor | null) {
  if (!cursor) return undefined
  const announcementRank = cursor.isAnnouncement ? 1 : 0
  const stickyRank = cursor.isSticky ? 1 : 0
  return sql`(
    (${sfSocialPosts.isAnnouncement}::int < ${announcementRank})
    OR (
      ${sfSocialPosts.isAnnouncement} = ${cursor.isAnnouncement}
      AND ${sfSocialPosts.isSticky}::int < ${stickyRank}
    )
    OR (
      ${sfSocialPosts.isAnnouncement} = ${cursor.isAnnouncement}
      AND ${sfSocialPosts.isSticky} = ${cursor.isSticky}
      AND (
        ${sfSocialPosts.createdAt} < ${cursor.createdAt}
        OR (
          ${sfSocialPosts.createdAt} = ${cursor.createdAt}
          AND ${sfSocialPosts.id} < ${cursor.id}
        )
      )
    )
  )`
}

/** Wall posts for `/feed/g/[slug]` (newest first). */
export async function listGroupWallPosts(
  groupId: string,
  opts?: {
    limit?: number
    cursor?: HomeFeedCursor | null
    viewerUserId?: string | null
    isGroupMember?: boolean
    isGroupModerator?: boolean
    canManagePosts?: boolean
  },
): Promise<PostRecord[]> {
  const id = groupId.trim()
  if (!id) return []
  const limit = Math.min(Math.max(1, Math.floor(opts?.limit ?? 50)), 100)
  const filterForViewer = opts != null && 'viewerUserId' in opts
  const batch = filterForViewer ? Math.min(Math.max(limit, 1), 100) : limit
  const visible: PostRecord[] = []
  let wallCursor = await resolveGroupWallCursor(opts?.cursor ?? null)

  try {
    while (visible.length < limit) {
      const rows = await db
        .select()
        .from(sfSocialPosts)
        .where(
          and(
            eq(sfSocialPosts.groupId, id),
            eq(sfSocialPosts.audience, 'group'),
            groupWallCursorSql(wallCursor),
          ),
        )
        .orderBy(
          desc(sfSocialPosts.isAnnouncement),
          desc(sfSocialPosts.isSticky),
          desc(sfSocialPosts.createdAt),
          desc(sfSocialPosts.id),
        )
        .limit(batch)
      const posts = rows.map(mapPostRow).filter((row): row is PostRecord => Boolean(row))
      if (posts.length === 0) break
      const kept = filterForViewer
        ? await filterWallPostsForViewer(opts?.viewerUserId ?? null, posts, {
            isGroupMember: opts?.isGroupMember,
            isGroupModerator: opts?.isGroupModerator,
            canManagePosts: opts?.canManagePosts,
          })
        : posts
      for (const post of kept) {
        visible.push(post)
        if (visible.length >= limit) break
      }
      const last = posts[posts.length - 1]!
      wallCursor = {
        createdAt: last.createdAt,
        id: last.id,
        isAnnouncement: last.isAnnouncement,
        isSticky: last.isSticky,
      }
      if (!filterForViewer || posts.length < batch) break
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) return []
    throw error
  }

  return hydratePostsMedia(visible)
}

export async function countActiveGroupMembers(groupId: string): Promise<number> {
  const id = groupId.trim()
  if (!id) return 0
  try {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(sfSocialGroupMembers)
      .where(
        and(
          eq(sfSocialGroupMembers.groupId, id),
          eq(sfSocialGroupMembers.status, 'active'),
        ),
      )
    return Number(rows[0]?.count) || 0
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) return 0
    throw error
  }
}

function mapRank(row: typeof sfSocialGroupRanks.$inferSelect): GroupRankRecord {
  return normalizeGroupRankRecord({
    id: row.id,
    groupId: row.groupId,
    name: row.name,
    sortOrder: row.sortOrder,
    canAnnounce: row.canAnnounce,
    canManageDocuments: row.canManageDocuments,
    canManageCalendar: row.canManageCalendar,
    canManageMembers: row.canManageMembers,
    canSetRank: row.canSetRank,
    assignableRankIds: row.assignableRankIds,
    canRecruit: row.canRecruit,
    canRemoveMember: row.canRemoveMember,
    canSetSticky: row.canSetSticky,
    canModerateGroup: row.canModerateGroup,
    canCreateAlbums: row.canCreateAlbums,
    seedId: row.seedId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  })
}

function rankInsertValues(rank: GroupRankRecord) {
  return {
    id: rank.id,
    groupId: rank.groupId,
    name: rank.name,
    sortOrder: rank.sortOrder,
    canAnnounce: rank.canAnnounce,
    canManageDocuments: rank.canManageDocuments,
    canManageCalendar: rank.canManageCalendar,
    canManageMembers: rank.canManageMembers,
    canSetRank: rank.canSetRank,
    assignableRankIds: rank.assignableRankIds,
    canRecruit: rank.canRecruit,
    canRemoveMember: rank.canRemoveMember,
    canSetSticky: rank.canSetSticky,
    canModerateGroup: rank.canModerateGroup,
    canCreateAlbums: rank.canCreateAlbums,
    seedId: rank.seedId,
    createdAt: rank.createdAt,
    updatedAt: rank.updatedAt,
  }
}

function mapDocument(
  row: typeof sfSocialGroupDocuments.$inferSelect,
): GroupDocumentRecord {
  return {
    id: row.id,
    groupId: row.groupId,
    mediaId: row.mediaId,
    title: row.title,
    addedByUserId: row.addedByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export async function findGroupRank(rankId: string): Promise<GroupRankRecord | null> {
  const id = rankId.trim()
  if (!id) return null
  try {
    const rows = await db
      .select()
      .from(sfSocialGroupRanks)
      .where(eq(sfSocialGroupRanks.id, id))
      .limit(1)
    return rows[0] ? mapRank(rows[0]) : null
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_ranks|does not exist|relation/i.test(msg)) return null
    throw error
  }
}

export async function listGroupRanks(groupId: string): Promise<GroupRankRecord[]> {
  const id = groupId.trim()
  if (!id) return []
  try {
    const rows = await db
      .select()
      .from(sfSocialGroupRanks)
      .where(eq(sfSocialGroupRanks.groupId, id))
      .orderBy(sfSocialGroupRanks.sortOrder, sfSocialGroupRanks.name)
    return rows.map(mapRank)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_ranks|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

export async function listGroupDocuments(
  groupId: string,
): Promise<GroupDocumentRecord[]> {
  const id = groupId.trim()
  if (!id) return []
  try {
    const rows = await db
      .select()
      .from(sfSocialGroupDocuments)
      .where(eq(sfSocialGroupDocuments.groupId, id))
      .orderBy(desc(sfSocialGroupDocuments.createdAt))
    return rows.map(mapDocument)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_documents|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

export async function listActiveGroupMembers(
  groupId: string,
): Promise<GroupMemberRecord[]> {
  const id = groupId.trim()
  if (!id) return []
  try {
    const rows = await db
      .select()
      .from(sfSocialGroupMembers)
      .where(
        and(
          eq(sfSocialGroupMembers.groupId, id),
          eq(sfSocialGroupMembers.status, 'active'),
        ),
      )
      .orderBy(sfSocialGroupMembers.createdAt)
    return rows.map(mapMembership).filter((row): row is GroupMemberRecord => Boolean(row))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

export async function listRequestedGroupMembers(
  groupId: string,
): Promise<GroupMemberRecord[]> {
  const id = groupId.trim()
  if (!id) return []
  try {
    const rows = await db
      .select()
      .from(sfSocialGroupMembers)
      .where(
        and(
          eq(sfSocialGroupMembers.groupId, id),
          eq(sfSocialGroupMembers.status, 'requested'),
        ),
      )
      .orderBy(sfSocialGroupMembers.createdAt)
    return rows.map(mapMembership).filter((row): row is GroupMemberRecord => Boolean(row))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) return []
    throw error
  }
}

async function loadActorRank(
  membership: GroupMemberRecord | null,
): Promise<GroupRankRecord | null> {
  if (!membership?.rankId) return null
  return findGroupRank(membership.rankId)
}

async function recruitRankIdForGroup(
  group: GroupRecord | null,
): Promise<string | null> {
  if (!group) return null
  const category = await findGroupCategory(group.categoryId)
  if (category && (category.kind === 'team' || category.kind === 'association')) {
    await seedDefaultGroupRanks(
      { groupId: group.id, actorUserId: group.ownerUserId },
      { staffOverride: true },
    )
  }
  const live = (await findGroup(group.id)) ?? group
  const ranks = await listGroupRanks(live.id)
  return recruitRankIdForNewMember(category?.kind ?? null, ranks)
}

export async function seedDefaultGroupRanks(
  input: SeedDefaultGroupRanksInput,
  extras?: { staffOverride?: boolean },
): Promise<
  | { ok: true; ranks: GroupRankRecord[]; seeded: boolean; group: GroupRecord }
  | { ok: false; reason: GroupToolsRefuseReason }
> {
  const [group, actorMembership] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
  ])
  const category = group ? await findGroupCategory(group.categoryId) : null
  const existing = group ? await listGroupRanks(group.id) : []
  const decision = decideSeedDefaultGroupRanks(
    group,
    category,
    actorMembership,
    existing,
    input,
    { staffOverride: extras?.staffOverride },
  )
  if (!decision.ok) return decision
  if (!decision.seeded && decision.group.ranksSeededAt && !group?.ranksSeededAt) {
    try {
      await db
        .update(sfSocialGroups)
        .set({
          ranksSeededAt: decision.group.ranksSeededAt,
          updatedAt: decision.group.updatedAt,
        })
        .where(eq(sfSocialGroups.id, decision.group.id))
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      if (/sf_social_groups|does not exist|relation/i.test(msg)) {
        return { ok: false, reason: 'invalid' }
      }
      throw error
    }
    return decision
  }
  if (!decision.seeded) return decision
  try {
    await db.transaction(async (tx) => {
      for (const rank of decision.ranks) {
        await tx.insert(sfSocialGroupRanks).values(rankInsertValues(rank))
      }
      await tx
        .update(sfSocialGroups)
        .set({
          ranksSeededAt: decision.group.ranksSeededAt,
          updatedAt: decision.group.updatedAt,
        })
        .where(eq(sfSocialGroups.id, decision.group.id))
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_ranks|sf_social_groups|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function createGroupRank(
  input: CreateGroupRankInput,
  extras?: { staffOverride?: boolean },
): Promise<GroupRankMutationResult> {
  const [group, actorMembership, ranks] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
    listGroupRanks(input.groupId),
  ])
  const category = group ? await findGroupCategory(group.categoryId) : null
  const decision = decideCreateGroupRank(group, category, actorMembership, input, {
    rankCount: ranks.length,
    staffOverride: extras?.staffOverride,
  })
  if (!decision.ok) return decision
  try {
    await db.insert(sfSocialGroupRanks).values(rankInsertValues(decision.rank))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_ranks|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function updateGroupRank(
  input: UpdateGroupRankInput,
  extras?: { staffOverride?: boolean },
): Promise<GroupRankMutationResult> {
  const [group, actorMembership, rank] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
    findGroupRank(input.rankId),
  ])
  const category = group ? await findGroupCategory(group.categoryId) : null
  const decision = decideUpdateGroupRank(
    group,
    category,
    actorMembership,
    rank,
    input,
    { staffOverride: extras?.staffOverride },
  )
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialGroupRanks)
      .set(rankInsertValues(decision.rank))
      .where(eq(sfSocialGroupRanks.id, decision.rank.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_ranks|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function assignGroupRank(
  input: AssignGroupRankInput,
  extras?: { staffOverride?: boolean },
): Promise<GroupMemberToolsResult> {
  const [group, actorMembership, targetMembership] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
    findGroupMembership(input.groupId, input.targetUserId),
  ])
  const category = group ? await findGroupCategory(group.categoryId) : null
  const rankId = input.rankId?.trim() || null
  const rank = rankId ? await findGroupRank(rankId) : null
  const actorRank = await loadActorRank(actorMembership)
  const targetCurrentRank = await loadActorRank(targetMembership)
  const decision = decideAssignGroupRank(
    group,
    category,
    actorMembership,
    targetMembership,
    rank,
    input,
    {
      staffOverride: extras?.staffOverride,
      actorRank,
      targetCurrentRank,
    },
  )
  if (!decision.ok) return decision
  try {
    await upsertMembership(decision.membership)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function setGroupMemberRole(
  input: SetGroupMemberRoleInput,
  extras?: { staffOverride?: boolean },
): Promise<GroupMemberToolsResult> {
  const [group, actorMembership, targetMembership] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
    findGroupMembership(input.groupId, input.targetUserId),
  ])
  const decision = decideSetGroupMemberRole(
    group,
    actorMembership,
    targetMembership,
    input,
    { staffOverride: extras?.staffOverride },
  )
  if (!decision.ok) return decision
  try {
    await upsertMembership(decision.membership)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function removeGroupMember(
  input: RemoveGroupMemberInput,
  extras?: { staffOverride?: boolean },
): Promise<
  | { ok: true; removed: GroupMemberRecord }
  | { ok: false; reason: GroupToolsRefuseReason }
> {
  const [group, actorMembership, targetMembership] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
    findGroupMembership(input.groupId, input.targetUserId),
  ])
  const category = group ? await findGroupCategory(group.categoryId) : null
  const actorRank = await loadActorRank(actorMembership)
  const decision = decideRemoveGroupMember(
    group,
    category,
    actorMembership,
    actorRank,
    targetMembership,
    input,
    { staffOverride: extras?.staffOverride },
  )
  if (!decision.ok) return decision
  try {
    await db
      .delete(sfSocialGroupMembers)
      .where(eq(sfSocialGroupMembers.id, decision.removed.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_members|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function addGroupDocument(
  input: AddGroupDocumentInput,
  extras?: { staffOverride?: boolean },
): Promise<GroupDocumentMutationResult> {
  const { loadSocialModuleSettings } = await import('./settings')
  const [group, actorMembership, pack] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
    loadSocialModuleSettings(),
  ])
  const category = group ? await findGroupCategory(group.categoryId) : null
  const actorRank = await loadActorRank(actorMembership)
  const mediaId = input.mediaId.trim()
  let mediaExists = false
  if (mediaId) {
    const { memberOwnsMedia } = await import('@/modules/media/api.server')
    mediaExists = await memberOwnsMedia(input.actorUserId.trim(), mediaId)
  }
  const decision = decideAddGroupDocument(
    group,
    category,
    actorMembership,
    actorRank,
    input,
    {
      mediaExists,
      allowGroupDocuments: pack.settings.allowGroupDocuments,
      staffOverride: extras?.staffOverride,
    },
  )
  if (!decision.ok) return decision
  try {
    await db.insert(sfSocialGroupDocuments).values({
      id: decision.document.id,
      groupId: decision.document.groupId,
      mediaId: decision.document.mediaId,
      title: decision.document.title,
      addedByUserId: decision.document.addedByUserId,
      createdAt: decision.document.createdAt,
      updatedAt: decision.document.updatedAt,
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group_documents|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function announceGroupPost(
  input: AnnounceGroupPostInput,
  extras?: { staffOverride?: boolean },
): Promise<GroupAnnounceResult> {
  const { loadSocialModuleSettings } = await import('./settings')
  const [group, actorMembership, post, pack] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
    findPost(input.postId),
    loadSocialModuleSettings(),
  ])
  const category = group ? await findGroupCategory(group.categoryId) : null
  const actorRank = await loadActorRank(actorMembership)
  const decision = decideAnnounceGroupPost(
    group,
    category,
    actorMembership,
    actorRank,
    post,
    input,
    {
      allowGroupAnnouncements: pack.settings.allowGroupAnnouncements,
      staffOverride: extras?.staffOverride,
    },
  )
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialPosts)
      .set({
        isAnnouncement: true,
        updatedAt: decision.post.updatedAt,
      })
      .where(eq(sfSocialPosts.id, decision.post.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

/**
 * Announce then emit `product:social/group.announced`.
 * Mail failure does not roll back the pin.
 */
export async function announceGroupPostNotifying(
  input: AnnounceGroupPostInput,
  extras?: { staffOverride?: boolean },
): Promise<GroupAnnounceResult> {
  const { emitGroupAnnouncedEmail } = await import('./email')
  return announceGroupPostWithMail(
    () => announceGroupPost(input, extras),
    async (post) => {
      await emitGroupAnnouncedEmail({
        groupId: post.groupId ?? input.groupId,
        postId: post.id,
        actorUserId: input.actorUserId,
      })
    },
  )
}

/** Pin a wall post without announcement mail. */
export async function stickyGroupPost(
  input: StickyGroupPostInput,
  extras?: { staffOverride?: boolean },
): Promise<GroupAnnounceResult> {
  const [group, actorMembership, post] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
    findPost(input.postId),
  ])
  const category = group ? await findGroupCategory(group.categoryId) : null
  const actorRank = await loadActorRank(actorMembership)
  const decision = decideStickyGroupPost(
    group,
    category,
    actorMembership,
    actorRank,
    post,
    input,
    { staffOverride: extras?.staffOverride },
  )
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialPosts)
      .set({
        isSticky: true,
        updatedAt: decision.post.updatedAt,
      })
      .where(eq(sfSocialPosts.id, decision.post.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_posts|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function setGroupCover(input: {
  groupId: string
  actorUserId: string
  coverMediaId: string | null
  coverFrame?: { x: number; y: number; zoom: number } | null
  staffOverride?: boolean
}): Promise<GroupMutationResult> {
  const [group, actorMembership] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
  ])
  const decision = decideSetGroupCover(
    group,
    actorMembership,
    {
      coverMediaId: input.coverMediaId,
      coverFrame: input.coverFrame,
    },
    { staffOverride: input.staffOverride },
  )
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialGroups)
      .set({
        coverMediaId: decision.group.coverMediaId,
        extensions: decision.group.extensions,
        updatedAt: decision.group.updatedAt,
      })
      .where(eq(sfSocialGroups.id, decision.group.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_groups|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function setGroupFormDefinition(
  input: SetGroupFormDefinitionInput,
  extras?: { staffOverride?: boolean },
): Promise<
  | { ok: true; group: GroupRecord }
  | { ok: false; reason: GroupToolsRefuseReason }
> {
  const { loadSocialModuleSettings } = await import('./settings')
  const [group, actorMembership, pack] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
    loadSocialModuleSettings(),
  ])
  const decision = decideSetGroupFormDefinition(group, actorMembership, input, {
    allowGroupJoinForm: pack.settings.allowGroupJoinForm,
    staffOverride: extras?.staffOverride,
  })
  if (!decision.ok) return decision
  try {
    await db
      .update(sfSocialGroups)
      .set({
        formDefinitionId: decision.group.formDefinitionId,
        updatedAt: decision.group.updatedAt,
      })
      .where(eq(sfSocialGroups.id, decision.group.id))
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_groups|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export async function transferGroup(
  input: Omit<TransferGroupInput, 'interact'> & { interact?: CanInteractContext },
  extras?: { staffOverride?: boolean },
): Promise<GroupTransferResult> {
  const interact =
    input.interact ??
    (await loadInteractContext(input.actorUserId, input.newOwnerUserId))
  const full: TransferGroupInput = { ...input, interact }
  const [group, actorMembership, newOwnerMembership] = await Promise.all([
    findGroup(full.groupId),
    findGroupMembership(full.groupId, full.actorUserId),
    findGroupMembership(full.groupId, full.newOwnerUserId),
  ])
  const currentOwnerMembership = group
    ? await findGroupMembership(group.id, group.ownerUserId)
    : null
  const decision = decideTransferGroup(
    group,
    actorMembership,
    newOwnerMembership,
    full,
    {
      staffOverride: extras?.staffOverride,
      currentOwnerMembership,
    },
  )
  if (!decision.ok) return decision
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(sfSocialGroups)
        .set({
          ownerUserId: decision.group.ownerUserId,
          updatedAt: decision.group.updatedAt,
        })
        .where(eq(sfSocialGroups.id, decision.group.id))
      await tx
        .update(sfSocialGroupMembers)
        .set({
          role: decision.previousOwner.role,
          rankId: decision.previousOwner.rankId,
          updatedAt: decision.previousOwner.updatedAt,
        })
        .where(eq(sfSocialGroupMembers.id, decision.previousOwner.id))
      await tx
        .update(sfSocialGroupMembers)
        .set({
          role: decision.newOwner.role,
          rankId: decision.newOwner.rankId,
          updatedAt: decision.newOwner.updatedAt,
        })
        .where(eq(sfSocialGroupMembers.id, decision.newOwner.id))
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_group|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

async function persistDeleteGroup(tx: SocialDbTx, gid: string): Promise<void> {
  const wall = await tx
    .select({ id: sfSocialPosts.id })
    .from(sfSocialPosts)
    .where(eq(sfSocialPosts.groupId, gid))
  const postIds = wall.map((row) => row.id)
  if (postIds.length > 0) {
    await tx.delete(sfSocialComments).where(inArray(sfSocialComments.postId, postIds))
    await tx
      .delete(sfSocialReactions)
      .where(
        and(
          eq(sfSocialReactions.targetType, 'post'),
          inArray(sfSocialReactions.targetId, postIds),
        ),
      )
    await tx
      .delete(sfSocialPostMedia)
      .where(inArray(sfSocialPostMedia.postId, postIds))
    await tx
      .delete(sfSocialActivities)
      .where(inArray(sfSocialActivities.postId, postIds))
    // Post report rows are kept (post delete rule).
    await tx.delete(sfSocialPosts).where(inArray(sfSocialPosts.id, postIds))
  }
  await tx
    .delete(sfSocialGroupDocuments)
    .where(eq(sfSocialGroupDocuments.groupId, gid))
  await tx.delete(sfSocialGroupRanks).where(eq(sfSocialGroupRanks.groupId, gid))
  await tx
    .delete(sfSocialGroupMembers)
    .where(eq(sfSocialGroupMembers.groupId, gid))
  // Group reports have no keep rule (unlike post delete). Close open rows so
  // the queue does not keep an open report for a missing group. Resolve still
  // updates the same report id after this delete.
  await tx
    .update(sfSocialReports)
    .set({ status: 'dismissed', updatedAt: new Date() })
    .where(
      and(eq(sfSocialReports.groupId, gid), eq(sfSocialReports.status, 'open')),
    )
  await tx.delete(sfSocialGroups).where(eq(sfSocialGroups.id, gid))
}

export async function deleteGroup(
  input: DeleteGroupInput,
  extras?: { staffOverride?: boolean; tx?: SocialDbTx },
): Promise<GroupDeleteResult> {
  const [group, actorMembership] = await Promise.all([
    findGroup(input.groupId),
    findGroupMembership(input.groupId, input.actorUserId),
  ])
  const decision = decideDeleteGroup(group, actorMembership, input, {
    staffOverride: extras?.staffOverride,
  })
  if (!decision.ok) return decision
  const gid = decision.groupId
  try {
    if (extras?.tx) {
      await persistDeleteGroup(extras.tx, gid)
    } else {
      await db.transaction(async (tx) => {
        await persistDeleteGroup(tx, gid)
      })
    }
  } catch (error) {
    if (extras?.tx) throw error
    const msg = error instanceof Error ? error.message : String(error)
    if (/sf_social_|does not exist|relation/i.test(msg)) {
      return { ok: false, reason: 'invalid' }
    }
    throw error
  }
  return decision
}

export { canManageGroupMembers }
export type { CanInteractContext }
