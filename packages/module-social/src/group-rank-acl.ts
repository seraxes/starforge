/**
 * Group rank × ACL matrix helpers.
 * Rows are ranks. Horizontal flags are ACL. Set rank stores assignable ids.
 */

import { GROUP_RANK_CAP } from './group-tools'

export { GROUP_RANK_CAP }
export const NEW_GROUP_RANK_ID_PREFIX = 'new:'

export const GROUP_RANK_ACL_FLAGS = [
  ['canRecruit', 'groupWizardRankFlagRecruit'],
  ['canRemoveMember', 'groupWizardRankFlagRemove'],
  ['canAnnounce', 'groupWizardRankFlagAnnounce'],
  ['canSetSticky', 'groupWizardRankFlagSticky'],
  ['canModerateGroup', 'groupWizardRankFlagModerate'],
  ['canCreateAlbums', 'groupWizardRankFlagAlbums'],
  ['canManageDocuments', 'groupWizardRankFlagAssets'],
  ['canManageCalendar', 'groupWizardRankFlagCalendar'],
] as const

export type GroupRankAclFlagKey = (typeof GROUP_RANK_ACL_FLAGS)[number][0]

export type GroupRankAclDraft = {
  id: string
  name: string
  seedId: string | null
  canSetRank: boolean
  assignableRankIds: string[]
  canRecruit: boolean
  canRemoveMember: boolean
  canAnnounce: boolean
  canSetSticky: boolean
  canModerateGroup: boolean
  canCreateAlbums: boolean
  canManageDocuments: boolean
  canManageCalendar: boolean
}

export type AddGroupRankDraftResult =
  | { ok: true; ranks: GroupRankAclDraft[] }
  | { ok: false; reason: 'rank_cap' }

export function isNewGroupRankId(id: string): boolean {
  return id.trim().startsWith(NEW_GROUP_RANK_ID_PREFIX)
}

export function emptyGroupRankDraft(id: string): GroupRankAclDraft {
  return {
    id,
    name: '',
    seedId: null,
    canSetRank: false,
    assignableRankIds: [],
    canRecruit: false,
    canRemoveMember: false,
    canAnnounce: false,
    canSetSticky: false,
    canModerateGroup: false,
    canCreateAlbums: false,
    canManageDocuments: false,
    canManageCalendar: false,
  }
}

export function rankDraftFromAclRecord(rank: {
  id: string
  name: string
  seedId?: string | null
  canSetRank?: boolean
  assignableRankIds?: readonly string[]
  canRecruit?: boolean
  canRemoveMember?: boolean
  canAnnounce?: boolean
  canSetSticky?: boolean
  canModerateGroup?: boolean
  canCreateAlbums?: boolean
  canManageDocuments?: boolean
  canManageCalendar?: boolean
}): GroupRankAclDraft {
  return {
    id: rank.id,
    name: rank.name,
    seedId: rank.seedId?.trim() || null,
    canSetRank: Boolean(rank.canSetRank),
    assignableRankIds: uniqueRankIds(rank.assignableRankIds ?? []),
    canRecruit: Boolean(rank.canRecruit),
    canRemoveMember: Boolean(rank.canRemoveMember),
    canAnnounce: Boolean(rank.canAnnounce),
    canSetSticky: Boolean(rank.canSetSticky),
    canModerateGroup: Boolean(rank.canModerateGroup),
    canCreateAlbums: Boolean(rank.canCreateAlbums),
    canManageDocuments: Boolean(rank.canManageDocuments),
    canManageCalendar: Boolean(rank.canManageCalendar),
  }
}

export function addGroupRankDraft(
  ranks: readonly GroupRankAclDraft[],
  id: string,
): AddGroupRankDraftResult {
  if (ranks.length >= GROUP_RANK_CAP) return { ok: false, reason: 'rank_cap' }
  const nextId = id.trim()
  if (!nextId) return { ok: false, reason: 'rank_cap' }
  return { ok: true, ranks: [...ranks, emptyGroupRankDraft(nextId)] }
}

export function applyAssignableRanks(
  rank: GroupRankAclDraft,
  assignableRankIds: readonly string[],
): GroupRankAclDraft {
  const ids = uniqueRankIds(assignableRankIds)
  return {
    ...rank,
    assignableRankIds: ids,
    canSetRank: ids.length > 0,
  }
}

export function remapAssignableRankIds(
  ranks: readonly GroupRankAclDraft[],
  idMap: ReadonlyMap<string, string>,
): GroupRankAclDraft[] {
  return ranks.map((rank) => ({
    ...rank,
    id: idMap.get(rank.id) ?? rank.id,
    assignableRankIds: uniqueRankIds(
      rank.assignableRankIds.map((id) => idMap.get(id) ?? id),
    ),
  }))
}

export function groupRankDraftsReadyToSave(
  ranks: readonly GroupRankAclDraft[],
): boolean {
  if (ranks.length < 1 || ranks.length > GROUP_RANK_CAP) return false
  return ranks.every((rank) => rank.id.trim() && rank.name.trim())
}

function uniqueRankIds(ids: readonly string[]): string[] {
  const seen = new Set<string>()
  const next: string[] = []
  for (const raw of ids) {
    const id = raw.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    next.push(id)
  }
  return next
}
