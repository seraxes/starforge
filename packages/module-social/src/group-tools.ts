/**
 * product:social team / association tools — ranks, documents, announcements,
 * sticky pins, formDefinitionId bind, remove / transfer / delete.
 *
 * Owner and admin are structural roles. A rank adds actions for a member.
 * A rank cannot remove, demote, or reassign the owner, and it cannot remove
 * an admin. Only the owner deletes or transfers the group. Ranks do not write
 * Core ACL. Calendar hosting lives on Events (`hostModule` / `hostKind` / `hostId`).
 * Social staff stay additive on every tool this slice touches.
 */

import { canInteract, isSocialBanned, type CanInteractContext } from './interact'
import {
  groupAllowsLiveWrite,
  type GroupCategoryKind,
  type GroupCategoryRecord,
  type GroupMemberRecord,
  type GroupMemberRole,
  type GroupRecord,
  type GroupRefuseReason,
} from './groups'
import type { PostRecord } from './posts'

export const GROUP_RANK_CAP = 10
export const GROUP_RANK_SEED_RECRUIT = 'recruit'

export const GROUP_RANK_SEED_IDS = [
  'co_founder',
  'officer',
  'veteran',
  'member',
  'recruit',
  'honorary',
] as const
export type GroupRankSeedId = (typeof GROUP_RANK_SEED_IDS)[number]

export type GroupRankRecord = {
  id: string
  groupId: string
  name: string
  sortOrder: number
  canAnnounce: boolean
  canManageDocuments: boolean
  canManageCalendar: boolean
  /** Legacy: true when Recruit or Remove member is on. */
  canManageMembers: boolean
  canSetRank: boolean
  assignableRankIds: string[]
  canRecruit: boolean
  canRemoveMember: boolean
  canSetSticky: boolean
  canModerateGroup: boolean
  canCreateAlbums: boolean
  seedId: string | null
  createdAt: Date
  updatedAt: Date
}

export type GroupDocumentRecord = {
  id: string
  groupId: string
  mediaId: string
  title: string
  addedByUserId: string
  createdAt: Date
  updatedAt: Date
}

export type GroupToolsRefuseReason =
  | GroupRefuseReason
  | 'not_owner'
  | 'not_team_tools'
  | 'protected_member'
  | 'unknown_media'
  | 'rank_required'
  | 'not_allowed'
  | 'rank_cap'

export type GroupRankMutationResult =
  | { ok: true; rank: GroupRankRecord }
  | { ok: false; reason: GroupToolsRefuseReason }

export type GroupDocumentMutationResult =
  | { ok: true; document: GroupDocumentRecord }
  | { ok: false; reason: GroupToolsRefuseReason }

export type GroupMemberToolsResult =
  | { ok: true; membership: GroupMemberRecord }
  | { ok: false; reason: GroupToolsRefuseReason }

export type GroupDeleteResult =
  | { ok: true; groupId: string }
  | { ok: false; reason: GroupToolsRefuseReason }

export type GroupTransferResult =
  | { ok: true; group: GroupRecord; previousOwner: GroupMemberRecord; newOwner: GroupMemberRecord }
  | { ok: false; reason: GroupToolsRefuseReason }

export type GroupAnnounceResult =
  | { ok: true; post: PostRecord }
  | { ok: false; reason: GroupToolsRefuseReason }

export type GroupRankFlagInput = {
  canAnnounce?: boolean
  canManageDocuments?: boolean
  canManageCalendar?: boolean
  canManageMembers?: boolean
  canSetRank?: boolean
  assignableRankIds?: readonly string[]
  canRecruit?: boolean
  canRemoveMember?: boolean
  canSetSticky?: boolean
  canModerateGroup?: boolean
  canCreateAlbums?: boolean
}

export type CreateGroupRankInput = GroupRankFlagInput & {
  groupId: string
  actorUserId: string
  name: string
  sortOrder?: number
}

export type UpdateGroupRankInput = GroupRankFlagInput & {
  groupId: string
  actorUserId: string
  rankId: string
  name?: string
}

export type AssignGroupRankInput = {
  groupId: string
  actorUserId: string
  targetUserId: string
  rankId: string | null
}

export type RemoveGroupMemberInput = {
  groupId: string
  actorUserId: string
  targetUserId: string
}

export type SetGroupMemberRoleInput = {
  groupId: string
  actorUserId: string
  targetUserId: string
  role: 'admin' | 'member'
}

export type AddGroupDocumentInput = {
  groupId: string
  actorUserId: string
  mediaId: string
  title?: string
}

export type AnnounceGroupPostInput = {
  groupId: string
  actorUserId: string
  postId: string
}

export type StickyGroupPostInput = {
  groupId: string
  actorUserId: string
  postId: string
}

export type TransferGroupInput = {
  groupId: string
  actorUserId: string
  newOwnerUserId: string
  interact: CanInteractContext
}

export type DeleteGroupInput = {
  groupId: string
  actorUserId: string
}

export type SetGroupFormDefinitionInput = {
  groupId: string
  actorUserId: string
  formDefinitionId: string | null
}

export type SeedDefaultGroupRanksInput = {
  groupId: string
  actorUserId: string
}

export type GroupEffectivePermissions = {
  canAnnounce: boolean
  canManageDocuments: boolean
  canManageCalendar: boolean
  /** Recruit or Remove member (legacy manage-members). */
  canManageMembers: boolean
  canSetRank: boolean
  canRecruit: boolean
  canRemoveMember: boolean
  canSetSticky: boolean
  canModerateGroup: boolean
  canCreateAlbums: boolean
  /** True when permission comes only from a rank (not owner/admin role). */
  membersViaRankOnly: boolean
  isOwner: boolean
  isAdmin: boolean
}

export type GroupStaffOpts = {
  now?: Date
  newId?: () => string
  /** App admin / admin.social edit — additive with group ACL. */
  staffOverride?: boolean
}

/** Team tools (ranks, docs, announcements) apply to team and association only. */
export function categorySupportsTeamTools(
  kind: GroupCategoryKind | string | null | undefined,
): boolean {
  return kind === 'team' || kind === 'association'
}

export function isGroupRankSeedId(value: string): value is GroupRankSeedId {
  return (GROUP_RANK_SEED_IDS as readonly string[]).includes(value)
}

function uniqueIds(ids: readonly string[] | null | undefined): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of ids ?? []) {
    const id = raw.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

export function normalizeAssignableRankIds(
  value: unknown,
): string[] {
  if (!Array.isArray(value)) return []
  return uniqueIds(value.filter((row): row is string => typeof row === 'string'))
}

/** Fill new G3 flags from a stored or partial rank row. */
export function normalizeGroupRankRecord(
  row: Partial<GroupRankRecord> &
    Pick<GroupRankRecord, 'id' | 'groupId' | 'name' | 'sortOrder' | 'createdAt' | 'updatedAt'> & {
      canAnnounce?: boolean
      canManageDocuments?: boolean
      canManageCalendar?: boolean
      canManageMembers?: boolean
    },
): GroupRankRecord {
  const legacyManage = Boolean(row.canManageMembers)
  const canRecruit =
    row.canRecruit !== undefined ? Boolean(row.canRecruit) : legacyManage
  const canRemoveMember =
    row.canRemoveMember !== undefined ? Boolean(row.canRemoveMember) : legacyManage
  return {
    id: row.id,
    groupId: row.groupId,
    name: row.name,
    sortOrder: row.sortOrder,
    canAnnounce: Boolean(row.canAnnounce),
    canManageDocuments: Boolean(row.canManageDocuments),
    canManageCalendar: Boolean(row.canManageCalendar),
    canManageMembers: canRecruit || canRemoveMember,
    canSetRank: Boolean(row.canSetRank),
    assignableRankIds: normalizeAssignableRankIds(row.assignableRankIds),
    canRecruit,
    canRemoveMember,
    canSetSticky: Boolean(row.canSetSticky),
    canModerateGroup: Boolean(row.canModerateGroup),
    canCreateAlbums: Boolean(row.canCreateAlbums),
    seedId: row.seedId?.trim() || null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function flagsFromInput(input: GroupRankFlagInput): Omit<
  GroupRankRecord,
  'id' | 'groupId' | 'name' | 'sortOrder' | 'seedId' | 'createdAt' | 'updatedAt'
> {
  const legacyManage = Boolean(input.canManageMembers)
  const canRecruit =
    input.canRecruit !== undefined ? Boolean(input.canRecruit) : legacyManage
  const canRemoveMember =
    input.canRemoveMember !== undefined
      ? Boolean(input.canRemoveMember)
      : legacyManage
  return {
    canAnnounce: Boolean(input.canAnnounce),
    canManageDocuments: Boolean(input.canManageDocuments),
    canManageCalendar: Boolean(input.canManageCalendar),
    canManageMembers: canRecruit || canRemoveMember,
    canSetRank: Boolean(input.canSetRank),
    assignableRankIds: uniqueIds(input.assignableRankIds ?? []),
    canRecruit,
    canRemoveMember,
    canSetSticky: Boolean(input.canSetSticky),
    canModerateGroup: Boolean(input.canModerateGroup),
    canCreateAlbums: Boolean(input.canCreateAlbums),
  }
}

export function resolveGroupPermissions(
  membership: GroupMemberRecord | null | undefined,
  rank: GroupRankRecord | null | undefined,
): GroupEffectivePermissions {
  const active = membership?.status === 'active'
  const role = active ? membership!.role : null
  const isOwner = role === 'owner'
  const isAdmin = role === 'admin'
  const structural = isOwner || isAdmin
  const rankOk =
    active && role === 'member' && rank && rank.groupId === membership!.groupId
      ? normalizeGroupRankRecord(rank)
      : null

  const canRecruit = structural || Boolean(rankOk?.canRecruit)
  const canRemoveMember = structural || Boolean(rankOk?.canRemoveMember)
  return {
    canAnnounce: structural || Boolean(rankOk?.canAnnounce),
    canManageDocuments: structural || Boolean(rankOk?.canManageDocuments),
    canManageCalendar: structural || Boolean(rankOk?.canManageCalendar),
    canManageMembers: canRecruit || canRemoveMember,
    canSetRank: structural || Boolean(rankOk?.canSetRank),
    canRecruit,
    canRemoveMember,
    canSetSticky: structural || Boolean(rankOk?.canSetSticky),
    canModerateGroup: structural || Boolean(rankOk?.canModerateGroup),
    canCreateAlbums: structural || Boolean(rankOk?.canCreateAlbums),
    membersViaRankOnly: !structural && Boolean(rankOk && (canRecruit || canRemoveMember)),
    isOwner,
    isAdmin,
  }
}

function requireTeamTools(
  category: GroupCategoryRecord | null | undefined,
): GroupToolsRefuseReason | null {
  if (!category) return 'not_found'
  if (!categorySupportsTeamTools(category.kind)) return 'not_team_tools'
  return null
}

function groupAllowsRankWrite(
  group: GroupRecord,
  actorUserId: string,
  staffOverride?: boolean,
): boolean {
  if (groupAllowsLiveWrite(group)) return true
  if (group.status !== 'draft') return false
  if (staffOverride) return true
  return group.ownerUserId === actorUserId.trim()
}

function requireActiveActor(
  membership: GroupMemberRecord | null | undefined,
  actorUserId: string,
  staffOverride?: boolean,
): GroupToolsRefuseReason | null {
  const actor = actorUserId.trim()
  if (!actor) return 'invalid'
  if (staffOverride) return null
  if (!membership || membership.userId !== actor || membership.status !== 'active') {
    return 'not_member'
  }
  return null
}

function actorIsOwnerAdminOrStaff(
  membership: GroupMemberRecord | null | undefined,
  staffOverride?: boolean,
): boolean {
  if (staffOverride) return true
  const perms = resolveGroupPermissions(membership, null)
  return perms.isOwner || perms.isAdmin
}

type DefaultRankSeed = {
  seedId: GroupRankSeedId
  name: string
  sortOrder: number
  flags: GroupRankFlagInput
}

const DEFAULT_RANK_SEEDS: readonly DefaultRankSeed[] = [
  {
    seedId: 'co_founder',
    name: 'Co-founder',
    sortOrder: 0,
    flags: {
      canSetRank: true,
      canRecruit: true,
      canRemoveMember: true,
      canAnnounce: true,
      canSetSticky: true,
      canModerateGroup: true,
      canCreateAlbums: true,
      canManageDocuments: true,
      canManageCalendar: true,
    },
  },
  {
    seedId: 'officer',
    name: 'Officer',
    sortOrder: 1,
    flags: {
      canSetRank: true,
      canRecruit: true,
      canRemoveMember: true,
      canAnnounce: true,
      canSetSticky: true,
      canModerateGroup: true,
      canCreateAlbums: true,
      canManageDocuments: true,
      canManageCalendar: true,
    },
  },
  {
    seedId: 'veteran',
    name: 'Veteran',
    sortOrder: 2,
    flags: {},
  },
  {
    seedId: 'member',
    name: 'Member',
    sortOrder: 3,
    flags: { canCreateAlbums: true },
  },
  {
    seedId: 'recruit',
    name: 'Recruit',
    sortOrder: 4,
    flags: {},
  },
  {
    seedId: 'honorary',
    name: 'Honorary member',
    sortOrder: 5,
    flags: {},
  },
]

export function defaultGroupRankSeeds(): readonly DefaultRankSeed[] {
  return DEFAULT_RANK_SEEDS
}

/** Recruit rank keyed by seed id, not the display name. */
export function findRecruitRank(
  ranks: readonly GroupRankRecord[],
): GroupRankRecord | null {
  return (
    ranks.find((row) => row.seedId === GROUP_RANK_SEED_RECRUIT) ?? null
  )
}

export function recruitRankIdForNewMember(
  categoryKind: GroupCategoryKind | string | null | undefined,
  ranks: readonly GroupRankRecord[],
): string | null {
  if (!categorySupportsTeamTools(categoryKind)) return null
  return findRecruitRank(ranks)?.id ?? null
}

/**
 * Album create: general groups, and team/association with zero ranks, keep
 * any-active-member create. A team/association with ranks uses Create albums.
 */
export function actorMayCreateGroupAlbum(input: {
  categoryKind: GroupCategoryKind | string | null | undefined
  rankCount: number
  membership: GroupMemberRecord | null | undefined
  rank: GroupRankRecord | null | undefined
  staffOverride?: boolean
}): boolean {
  if (input.staffOverride) return true
  if (!input.membership || input.membership.status !== 'active') return false
  if (!categorySupportsTeamTools(input.categoryKind) || input.rankCount <= 0) {
    return true
  }
  return resolveGroupPermissions(input.membership, input.rank).canCreateAlbums
}

function assignableIdsForSeed(
  seedId: GroupRankSeedId,
  idsBySeed: Record<GroupRankSeedId, string>,
): string[] {
  if (seedId === 'co_founder') {
    return GROUP_RANK_SEED_IDS.map((id) => idsBySeed[id])
  }
  if (seedId === 'officer') {
    return [
      idsBySeed.veteran,
      idsBySeed.member,
      idsBySeed.recruit,
      idsBySeed.honorary,
    ]
  }
  return []
}

/**
 * Seed the six default ranks once for a team or association with zero ranks.
 * Existing ranks stay. A later zero-rank state does not seed again.
 */
export function decideSeedDefaultGroupRanks(
  group: GroupRecord | null,
  category: GroupCategoryRecord | null,
  actorMembership: GroupMemberRecord | null,
  existingRanks: readonly GroupRankRecord[],
  input: SeedDefaultGroupRanksInput,
  opts?: GroupStaffOpts,
):
  | { ok: true; ranks: GroupRankRecord[]; seeded: boolean; group: GroupRecord }
  | { ok: false; reason: GroupToolsRefuseReason } {
  if (!group || group.id !== input.groupId.trim()) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  if (!actor) return { ok: false, reason: 'invalid' }
  if (!groupAllowsRankWrite(group, actor, opts?.staffOverride)) {
    return { ok: false, reason: 'not_found' }
  }
  const teamGate = requireTeamTools(category)
  if (teamGate) return { ok: false, reason: teamGate }
  const actorGate = requireActiveActor(actorMembership, actor, opts?.staffOverride)
  if (actorGate) return { ok: false, reason: actorGate }
  if (!actorIsOwnerAdminOrStaff(actorMembership, opts?.staffOverride) && group.ownerUserId !== actor) {
    return { ok: false, reason: 'not_admin' }
  }

  const now = opts?.now ?? new Date()
  if (group.ranksSeededAt || existingRanks.length > 0) {
    return {
      ok: true,
      ranks: existingRanks.map((row) => normalizeGroupRankRecord(row)),
      seeded: false,
      group: group.ranksSeededAt
        ? group
        : { ...group, ranksSeededAt: now, updatedAt: now },
    }
  }

  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const idsBySeed = {} as Record<GroupRankSeedId, string>
  for (const seed of DEFAULT_RANK_SEEDS) {
    idsBySeed[seed.seedId] = newId()
  }
  const ranks = DEFAULT_RANK_SEEDS.map((seed) => {
    const flags = flagsFromInput({
      ...seed.flags,
      assignableRankIds: assignableIdsForSeed(seed.seedId, idsBySeed),
    })
    return normalizeGroupRankRecord({
      id: idsBySeed[seed.seedId],
      groupId: group.id,
      name: seed.name,
      sortOrder: seed.sortOrder,
      seedId: seed.seedId,
      createdAt: now,
      updatedAt: now,
      ...flags,
    })
  })
  return {
    ok: true,
    ranks,
    seeded: true,
    group: { ...group, ranksSeededAt: now, updatedAt: now },
  }
}

/** Owner or admin may define ranks. Max 10. Draft rank step is allowed. */
export function decideCreateGroupRank(
  group: GroupRecord | null,
  category: GroupCategoryRecord | null,
  actorMembership: GroupMemberRecord | null,
  input: CreateGroupRankInput,
  opts?: GroupStaffOpts & { rankCount?: number },
): GroupRankMutationResult {
  if (!group || group.id !== input.groupId.trim()) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  if (!groupAllowsRankWrite(group, actor, opts?.staffOverride)) {
    return { ok: false, reason: 'not_found' }
  }
  const teamGate = requireTeamTools(category)
  if (teamGate) return { ok: false, reason: teamGate }
  const actorGate = requireActiveActor(actorMembership, actor, opts?.staffOverride)
  if (actorGate) return { ok: false, reason: actorGate }
  if (!actorIsOwnerAdminOrStaff(actorMembership, opts?.staffOverride)) {
    return { ok: false, reason: 'not_admin' }
  }

  const name = input.name.trim()
  if (!name) return { ok: false, reason: 'invalid' }
  const rankCount = opts?.rankCount ?? 0
  if (rankCount >= GROUP_RANK_CAP) return { ok: false, reason: 'rank_cap' }

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const flags = flagsFromInput(input)
  return {
    ok: true,
    rank: normalizeGroupRankRecord({
      id: newId(),
      groupId: group.id,
      name,
      sortOrder: Number.isFinite(input.sortOrder) ? Number(input.sortOrder) : 0,
      seedId: null,
      createdAt: now,
      updatedAt: now,
      ...flags,
    }),
  }
}

/** Owner / admin / staff edit a rank name and flags (wizard rank step). */
export function decideUpdateGroupRank(
  group: GroupRecord | null,
  category: GroupCategoryRecord | null,
  actorMembership: GroupMemberRecord | null,
  rank: GroupRankRecord | null,
  input: UpdateGroupRankInput,
  opts?: GroupStaffOpts,
): GroupRankMutationResult {
  if (!group || group.id !== input.groupId.trim()) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  if (!groupAllowsRankWrite(group, actor, opts?.staffOverride)) {
    return { ok: false, reason: 'not_found' }
  }
  const teamGate = requireTeamTools(category)
  if (teamGate) return { ok: false, reason: teamGate }
  const actorGate = requireActiveActor(actorMembership, actor, opts?.staffOverride)
  if (actorGate) return { ok: false, reason: actorGate }
  if (!actorIsOwnerAdminOrStaff(actorMembership, opts?.staffOverride)) {
    return { ok: false, reason: 'not_admin' }
  }
  if (!rank || rank.id !== input.rankId.trim() || rank.groupId !== group.id) {
    return { ok: false, reason: 'not_found' }
  }

  const current = normalizeGroupRankRecord(rank)
  const name = input.name !== undefined ? input.name.trim() : current.name
  if (!name) return { ok: false, reason: 'invalid' }
  const flags = flagsFromInput({
    canAnnounce: input.canAnnounce ?? current.canAnnounce,
    canManageDocuments: input.canManageDocuments ?? current.canManageDocuments,
    canManageCalendar: input.canManageCalendar ?? current.canManageCalendar,
    canSetRank: input.canSetRank ?? current.canSetRank,
    assignableRankIds: input.assignableRankIds ?? current.assignableRankIds,
    canRecruit: input.canRecruit ?? current.canRecruit,
    canRemoveMember: input.canRemoveMember ?? current.canRemoveMember,
    canSetSticky: input.canSetSticky ?? current.canSetSticky,
    canModerateGroup: input.canModerateGroup ?? current.canModerateGroup,
    canCreateAlbums: input.canCreateAlbums ?? current.canCreateAlbums,
  })
  const now = opts?.now ?? new Date()
  return {
    ok: true,
    rank: {
      ...current,
      name,
      ...flags,
      updatedAt: now,
    },
  }
}

/**
 * Owner / admin / staff assign any rank. A rank with Set rank may assign only
 * stored ids, and only when the target’s current rank is also stored.
 * No self-assignment. Owner stays unranked.
 */
export function decideAssignGroupRank(
  group: GroupRecord | null,
  category: GroupCategoryRecord | null,
  actorMembership: GroupMemberRecord | null,
  targetMembership: GroupMemberRecord | null,
  rank: GroupRankRecord | null,
  input: AssignGroupRankInput,
  opts?: GroupStaffOpts & {
    actorRank?: GroupRankRecord | null
    targetCurrentRank?: GroupRankRecord | null
  },
): GroupMemberToolsResult {
  if (!group || group.id !== input.groupId.trim()) return { ok: false, reason: 'not_found' }
  const actor = input.actorUserId.trim()
  if (!groupAllowsRankWrite(group, actor, opts?.staffOverride)) {
    return { ok: false, reason: 'not_found' }
  }
  const teamGate = requireTeamTools(category)
  if (teamGate) return { ok: false, reason: teamGate }
  const actorGate = requireActiveActor(actorMembership, actor, opts?.staffOverride)
  if (actorGate) return { ok: false, reason: actorGate }

  const actorPerms = resolveGroupPermissions(actorMembership, opts?.actorRank ?? null)
  const structural = Boolean(opts?.staffOverride) || actorPerms.isOwner || actorPerms.isAdmin
  if (!structural && !actorPerms.canSetRank) return { ok: false, reason: 'not_admin' }

  if (actor === input.targetUserId.trim() && !opts?.staffOverride) {
    return { ok: false, reason: 'self' }
  }

  if (
    !targetMembership ||
    targetMembership.groupId !== group.id ||
    targetMembership.userId !== input.targetUserId.trim() ||
    targetMembership.status !== 'active'
  ) {
    return { ok: false, reason: 'not_member' }
  }
  if (targetMembership.role === 'owner') {
    return { ok: false, reason: 'protected_member' }
  }

  const rankId = input.rankId?.trim() || null
  if (rankId) {
    if (!rank || rank.id !== rankId || rank.groupId !== group.id) {
      return { ok: false, reason: 'not_found' }
    }
  }

  if (!structural) {
    const allowed = new Set(
      normalizeAssignableRankIds(opts?.actorRank?.assignableRankIds),
    )
    const currentId = targetMembership.rankId?.trim() || ''
    if (!currentId || !allowed.has(currentId)) {
      return { ok: false, reason: 'not_allowed' }
    }
    if (rankId && !allowed.has(rankId)) {
      return { ok: false, reason: 'not_allowed' }
    }
  }

  const now = opts?.now ?? new Date()
  return {
    ok: true,
    membership: {
      ...targetMembership,
      rankId,
      updatedAt: now,
    },
  }
}

/**
 * Remove an active member.
 * Owner may remove admin or member (not self).
 * Admin may remove members only.
 * Rank with Remove member may remove members only — never owner or admin.
 * Owner and admin may remove a member from a general group.
 */
export function decideRemoveGroupMember(
  group: GroupRecord | null,
  category: GroupCategoryRecord | null,
  actorMembership: GroupMemberRecord | null,
  actorRank: GroupRankRecord | null,
  targetMembership: GroupMemberRecord | null,
  input: RemoveGroupMemberInput,
  opts?: GroupStaffOpts,
):
  | { ok: true; removed: GroupMemberRecord }
  | { ok: false; reason: GroupToolsRefuseReason } {
  if (!group || group.id !== input.groupId.trim()) return { ok: false, reason: 'not_found' }
  if (!groupAllowsLiveWrite(group) && !opts?.staffOverride) {
    return { ok: false, reason: 'not_found' }
  }
  if (!category) return { ok: false, reason: 'not_found' }
  const actorGate = requireActiveActor(
    actorMembership,
    input.actorUserId,
    opts?.staffOverride,
  )
  if (actorGate) return { ok: false, reason: actorGate }

  const actor = input.actorUserId.trim()
  const target = input.targetUserId.trim()
  if (!target) return { ok: false, reason: 'invalid' }
  if (actor === target) return { ok: false, reason: 'self' }

  if (
    !targetMembership ||
    targetMembership.groupId !== group.id ||
    targetMembership.userId !== target ||
    targetMembership.status !== 'active'
  ) {
    return { ok: false, reason: 'not_member' }
  }

  const perms = resolveGroupPermissions(actorMembership, actorRank)
  const staff = Boolean(opts?.staffOverride)
  if (!staff && !perms.canRemoveMember && !perms.isOwner && !perms.isAdmin) {
    return { ok: false, reason: 'not_allowed' }
  }
  if (!staff && !categorySupportsTeamTools(category.kind) && !perms.isOwner && !perms.isAdmin) {
    return { ok: false, reason: 'not_allowed' }
  }

  if (targetMembership.role === 'owner') {
    return { ok: false, reason: 'protected_member' }
  }
  if (targetMembership.role === 'admin') {
    if (!staff && !perms.isOwner) return { ok: false, reason: 'protected_member' }
  } else if (targetMembership.role !== 'member') {
    return { ok: false, reason: 'protected_member' }
  }

  return { ok: true, removed: targetMembership }
}

/** Only the owner promotes / demotes admin (not via rank). Staff stay additive. */
export function decideSetGroupMemberRole(
  group: GroupRecord | null,
  actorMembership: GroupMemberRecord | null,
  targetMembership: GroupMemberRecord | null,
  input: SetGroupMemberRoleInput,
  opts?: GroupStaffOpts,
): GroupMemberToolsResult {
  if (!group || group.id !== input.groupId.trim()) return { ok: false, reason: 'not_found' }
  if (!groupAllowsLiveWrite(group) && !opts?.staffOverride) {
    return { ok: false, reason: 'not_found' }
  }
  const actorGate = requireActiveActor(
    actorMembership,
    input.actorUserId,
    opts?.staffOverride,
  )
  if (actorGate) return { ok: false, reason: actorGate }
  if (!opts?.staffOverride && actorMembership!.role !== 'owner') {
    return { ok: false, reason: 'not_owner' }
  }

  const target = input.targetUserId.trim()
  if (!target || target === input.actorUserId.trim()) return { ok: false, reason: 'self' }
  if (
    !targetMembership ||
    targetMembership.groupId !== group.id ||
    targetMembership.userId !== target ||
    targetMembership.status !== 'active'
  ) {
    return { ok: false, reason: 'not_member' }
  }
  if (targetMembership.role === 'owner') {
    return { ok: false, reason: 'protected_member' }
  }
  if (input.role !== 'admin' && input.role !== 'member') {
    return { ok: false, reason: 'invalid' }
  }

  const now = opts?.now ?? new Date()
  return {
    ok: true,
    membership: {
      ...targetMembership,
      role: input.role,
      rankId: input.role === 'admin' ? null : targetMembership.rankId,
      updatedAt: now,
    },
  }
}

/** Documents through Media — file stays in product:media. */
export function decideAddGroupDocument(
  group: GroupRecord | null,
  category: GroupCategoryRecord | null,
  actorMembership: GroupMemberRecord | null,
  actorRank: GroupRankRecord | null,
  input: AddGroupDocumentInput,
  opts?: GroupStaffOpts & {
    mediaExists?: boolean
    allowGroupDocuments?: boolean
  },
): GroupDocumentMutationResult {
  if (!group || group.id !== input.groupId.trim()) return { ok: false, reason: 'not_found' }
  if (!groupAllowsLiveWrite(group) && !opts?.staffOverride) {
    return { ok: false, reason: 'not_found' }
  }
  if (opts?.allowGroupDocuments === false) return { ok: false, reason: 'disabled' }
  const teamGate = requireTeamTools(category)
  if (teamGate) return { ok: false, reason: teamGate }
  const actorGate = requireActiveActor(
    actorMembership,
    input.actorUserId,
    opts?.staffOverride,
  )
  if (actorGate) return { ok: false, reason: actorGate }
  const perms = resolveGroupPermissions(actorMembership, actorRank)
  if (!opts?.staffOverride && !perms.canManageDocuments) {
    return { ok: false, reason: 'not_allowed' }
  }

  const mediaId = input.mediaId.trim()
  if (!mediaId) return { ok: false, reason: 'invalid' }
  if (opts?.mediaExists === false) return { ok: false, reason: 'unknown_media' }

  const now = opts?.now ?? new Date()
  const newId = opts?.newId ?? (() => crypto.randomUUID())
  const title = (input.title ?? '').trim() || mediaId
  return {
    ok: true,
    document: {
      id: newId(),
      groupId: group.id,
      mediaId,
      title,
      addedByUserId: input.actorUserId.trim(),
      createdAt: now,
      updatedAt: now,
    },
  }
}

/**
 * Mark a group wall post as an announcement (pinned).
 * Caller emits product:social/group.announced after persist (soft-fail).
 */
export function decideAnnounceGroupPost(
  group: GroupRecord | null,
  category: GroupCategoryRecord | null,
  actorMembership: GroupMemberRecord | null,
  actorRank: GroupRankRecord | null,
  post: PostRecord | null,
  input: AnnounceGroupPostInput,
  opts?: GroupStaffOpts & {
    allowGroupAnnouncements?: boolean
  },
): GroupAnnounceResult {
  if (!group || group.id !== input.groupId.trim()) return { ok: false, reason: 'not_found' }
  if (!groupAllowsLiveWrite(group) && !opts?.staffOverride) {
    return { ok: false, reason: 'not_found' }
  }
  if (opts?.allowGroupAnnouncements === false) return { ok: false, reason: 'disabled' }
  const teamGate = requireTeamTools(category)
  if (teamGate) return { ok: false, reason: teamGate }
  const actorGate = requireActiveActor(
    actorMembership,
    input.actorUserId,
    opts?.staffOverride,
  )
  if (actorGate) return { ok: false, reason: actorGate }
  const perms = resolveGroupPermissions(actorMembership, actorRank)
  if (!opts?.staffOverride && !perms.canAnnounce) {
    return { ok: false, reason: 'not_allowed' }
  }

  if (!post || post.id !== input.postId.trim()) return { ok: false, reason: 'not_found' }
  if (post.groupId !== group.id || post.audience !== 'group') {
    return { ok: false, reason: 'invalid' }
  }

  const now = opts?.now ?? new Date()
  return {
    ok: true,
    post: {
      ...post,
      isAnnouncement: true,
      updatedAt: now,
    },
  }
}

/**
 * Pin a wall post without announcement mail. A post may also be an announcement.
 */
export function decideStickyGroupPost(
  group: GroupRecord | null,
  category: GroupCategoryRecord | null,
  actorMembership: GroupMemberRecord | null,
  actorRank: GroupRankRecord | null,
  post: PostRecord | null,
  input: StickyGroupPostInput,
  opts?: GroupStaffOpts,
): GroupAnnounceResult {
  if (!group || group.id !== input.groupId.trim()) return { ok: false, reason: 'not_found' }
  if (!groupAllowsLiveWrite(group) && !opts?.staffOverride) {
    return { ok: false, reason: 'not_found' }
  }
  if (!category) return { ok: false, reason: 'not_found' }
  const actorGate = requireActiveActor(
    actorMembership,
    input.actorUserId,
    opts?.staffOverride,
  )
  if (actorGate) return { ok: false, reason: actorGate }
  const perms = resolveGroupPermissions(actorMembership, actorRank)
  const team = categorySupportsTeamTools(category.kind)
  if (!opts?.staffOverride) {
    if (team) {
      if (!perms.canSetSticky) return { ok: false, reason: 'not_allowed' }
    } else if (!perms.isOwner && !perms.isAdmin) {
      return { ok: false, reason: 'not_allowed' }
    }
  }

  if (!post || post.id !== input.postId.trim()) return { ok: false, reason: 'not_found' }
  if (post.groupId !== group.id || post.audience !== 'group') {
    return { ok: false, reason: 'invalid' }
  }

  const now = opts?.now ?? new Date()
  return {
    ok: true,
    post: {
      ...post,
      isSticky: true,
      updatedAt: now,
    },
  }
}

/** Owner / admin / staff may bind Forms join definition (closed groups). */
export function decideSetGroupFormDefinition(
  group: GroupRecord | null,
  actorMembership: GroupMemberRecord | null,
  input: SetGroupFormDefinitionInput,
  opts?: GroupStaffOpts & {
    allowGroupJoinForm?: boolean
  },
):
  | { ok: true; group: GroupRecord }
  | { ok: false; reason: GroupToolsRefuseReason } {
  if (!group || group.id !== input.groupId.trim()) return { ok: false, reason: 'not_found' }
  if (!groupAllowsLiveWrite(group) && !opts?.staffOverride) {
    return { ok: false, reason: 'not_found' }
  }
  if (opts?.allowGroupJoinForm === false) return { ok: false, reason: 'disabled' }
  if (group.visibility !== 'closed') return { ok: false, reason: 'not_closed' }
  const actorGate = requireActiveActor(
    actorMembership,
    input.actorUserId,
    opts?.staffOverride,
  )
  if (actorGate) return { ok: false, reason: actorGate }
  if (!actorIsOwnerAdminOrStaff(actorMembership, opts?.staffOverride)) {
    return { ok: false, reason: 'not_admin' }
  }

  const now = opts?.now ?? new Date()
  const formDefinitionId = input.formDefinitionId?.trim() || null
  return {
    ok: true,
    group: {
      ...group,
      formDefinitionId,
      updatedAt: now,
    },
  }
}

/**
 * Only the owner transfers ownership. Staff stay additive. Calls canInteract —
 * blocked / hidden / banned refuse (blocked-user case for this slice).
 */
export function decideTransferGroup(
  group: GroupRecord | null,
  actorMembership: GroupMemberRecord | null,
  newOwnerMembership: GroupMemberRecord | null,
  input: TransferGroupInput,
  opts?: GroupStaffOpts & { currentOwnerMembership?: GroupMemberRecord | null },
): GroupTransferResult {
  if (!group || group.id !== input.groupId.trim()) return { ok: false, reason: 'not_found' }
  if (!groupAllowsLiveWrite(group) && !opts?.staffOverride) {
    return { ok: false, reason: 'not_found' }
  }
  const actorGate = requireActiveActor(
    actorMembership,
    input.actorUserId,
    opts?.staffOverride,
  )
  if (actorGate) return { ok: false, reason: actorGate }
  if (!opts?.staffOverride && actorMembership!.role !== 'owner') {
    return { ok: false, reason: 'not_owner' }
  }

  const actor = input.actorUserId.trim()
  const nextOwner = input.newOwnerUserId.trim()
  if (!nextOwner) return { ok: false, reason: 'invalid' }
  if (actor === nextOwner && !opts?.staffOverride) return { ok: false, reason: 'self' }
  if (group.ownerUserId === nextOwner) return { ok: false, reason: 'self' }

  if (isSocialBanned(input.interact.actorBannedAt) || isSocialBanned(input.interact.otherBannedAt)) {
    return { ok: false, reason: 'banned' }
  }
  if (!canInteract(actor, nextOwner, input.interact)) {
    if (input.interact.isBlocked) return { ok: false, reason: 'blocked' }
    return { ok: false, reason: 'cannot_interact' }
  }

  if (
    !newOwnerMembership ||
    newOwnerMembership.groupId !== group.id ||
    newOwnerMembership.userId !== nextOwner ||
    newOwnerMembership.status !== 'active'
  ) {
    return { ok: false, reason: 'not_member' }
  }

  const previous =
    opts?.staffOverride && group.ownerUserId !== actor
      ? opts.currentOwnerMembership
      : actorMembership
  if (
    !previous ||
    previous.groupId !== group.id ||
    previous.userId !== group.ownerUserId ||
    previous.status !== 'active'
  ) {
    return { ok: false, reason: 'not_found' }
  }

  const now = opts?.now ?? new Date()
  const previousOwner: GroupMemberRecord = {
    ...previous,
    role: 'admin',
    rankId: null,
    updatedAt: now,
  }
  const newOwner: GroupMemberRecord = {
    ...newOwnerMembership,
    role: 'owner',
    rankId: null,
    updatedAt: now,
  }
  return {
    ok: true,
    group: {
      ...group,
      ownerUserId: nextOwner,
      updatedAt: now,
    },
    previousOwner,
    newOwner,
  }
}

/** Only the owner deletes the group. Staff stay additive. */
export function decideDeleteGroup(
  group: GroupRecord | null,
  actorMembership: GroupMemberRecord | null,
  input: DeleteGroupInput,
  opts?: GroupStaffOpts,
): GroupDeleteResult {
  if (!group || group.id !== input.groupId.trim()) return { ok: false, reason: 'not_found' }
  if (!groupAllowsLiveWrite(group) && !opts?.staffOverride) {
    return { ok: false, reason: 'not_found' }
  }
  const actorGate = requireActiveActor(
    actorMembership,
    input.actorUserId,
    opts?.staffOverride,
  )
  if (actorGate) return { ok: false, reason: actorGate }
  if (!opts?.staffOverride && actorMembership!.role !== 'owner') {
    return { ok: false, reason: 'not_owner' }
  }
  return { ok: true, groupId: group.id }
}

/**
 * Persist announce then emit mail. Mail failure does not roll back the pin.
 */
export async function announceGroupPostWithMail(
  persist: () => Promise<GroupAnnounceResult> | GroupAnnounceResult,
  emitMail: (post: PostRecord) => Promise<void>,
): Promise<GroupAnnounceResult> {
  const result = await persist()
  if (!result.ok) return result
  try {
    await emitMail(result.post)
  } catch {
    // Soft-fail — the announcement pin must stay.
  }
  return result
}

export type GroupMemberRoleWithRank = GroupMemberRole

/** Ensure GroupMemberRecord carries optional rankId (slice 14). */
export function withMemberRankId(
  row: Omit<GroupMemberRecord, 'rankId'> & { rankId?: string | null },
): GroupMemberRecord {
  return {
    ...row,
    rankId: row.rankId ?? null,
  }
}
