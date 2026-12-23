'use server'

import { headers } from 'next/headers'

import { refreshCurrentRoute, revalidatePath } from '@/core/content/defer-revalidate'

/**
 * Composer publishes must show on the open feed. Stale `revalidatePath` only
 * marks tags. `refreshCurrentRoute` paints this action's result. Other Social
 * writes stay stale-only: folding their page render into the action can 500
 * and hard-navigate to the site error page.
 */
function revalidateComposerPath(path: string): void {
  revalidatePath(path)
  refreshCurrentRoute()
}
import { requireAdminArea } from '@/core/acl/access'
import { getAppSession } from '@/core/auth/session'
import { getMusicCatalog, getReadyMusicProvider } from '@/core/music'
import type { MusicPreviewKind, MusicProviderId } from '@/core/music/types'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import { memberOwnsMedia } from '@/modules/media/api.server'
import { listPublicStickerAssets } from '@/modules/media/api.server'
import { searchPublicPersonas } from '@/modules/profiles/api.server'
import { sanitizeRichHtml } from '@/modules/rich-editor/api.server'

import {
  checkSocialHandleCheckRateLimit,
  checkSocialWriteRateLimit,
  SOCIAL_HANDLE_CHECK_RATE_LIMITED_MESSAGE,
  SOCIAL_WRITE_RATE_LIMITED_MESSAGE,
} from './rate-limit'

import {
  acceptFriendship,
  areBlocked,
  blockUser,
  cancelFriendship,
  declineFriendship,
  requestFriendshipNotifying,
  unblockUser,
  unfriend,
} from './friends-store'
import {
  acceptGroupInvite,
  addGroupDocument,
  announceGroupPostNotifying,
  approveGroupJoinRequest,
  assignGroupRank,
  activateGroup,
  createGroup,
  createGroupCategory,
  createGroupDraft,
  createGroupRank,
  createGroupWallPostInDb,
  seedDefaultGroupRanks,
  stickyGroupPost,
  updateGroupRank,
  declineGroupInvite,
  declineGroupJoinRequest,
  deleteGroup,
  inviteToGroupNotifying,
  isUserActiveGroupMember,
  isUserGroupModerator,
  joinGroup,
  leaveGroup,
  listOwnedGroups,
  removeGroupMember,
  renameGroup,
  setGroupCover,
  setGroupFormDefinition,
  setGroupMemberRole,
  setGroupModeration,
  setGroupVerified,
  transferGroup,
  updateGroupDraft,
} from './groups-store'
import {
  banMember,
  getMemberBannedAt,
  isMemberAccountHidden,
  unbanMember,
} from './members-store'
import { viewerMayModerateSocialContent } from './staff-grant'
import {
  addPageAdmin,
  adminUpdatePage,
  approvePageHandle,
  cancelPageHandlePending,
  checkPageHandleAvailability,
  claimPageHandle,
  createPage,
  createPageDraft,
  createPageWallPostInDb,
  deletePage,
  deletePageDraft,
  isUserPageAdmin,
  likePage,
  listOwnPageDrafts,
  publishPage,
  rejectPageHandle,
  setPageCover,
  setPageVerified,
  unlikePage,
  updatePageDraft,
  updatePageSettings,
} from './pages-store'
import {
  approvePendingPost,
  createPost,
  rejectPendingPost,
  setPostStaffHidden,
} from './posts-store'
import {
  addAlbumItem,
  createAlbum,
  deleteAlbum,
  findAlbum,
  removeAlbumItem,
} from './albums-store'
import { isAlbumOwnerType } from './albums'
import { createLinkPost, createSharePost } from './share-links-store'
import { followUser, unfollowUser } from './follows-store'
import { savePost, unsavePost } from './mentions-tags-saves-store'
import { hidePost, muteUser, unhidePost, unmuteUser } from './quiet-store'
import {
  closePoll,
  createCheckinPost,
  createPollPost,
  editPollPost,
  votePoll,
} from './polls-checkin-store'
import { POLL_OPTIONS_MAX, POLL_OPTIONS_MIN } from './polls-checkin'
import { splitPollOptionInput } from './stage'
import { canInteract } from './interact'
import {
  acceptChallenge,
  createChallenge,
  declineChallenge,
  inviteToChallengeNotifying,
  submitChallengeEntry,
} from './api.server'
import { setChallengeLikeInDb, findChallengeById } from './challenge-store'
import { areFriends } from './friends-store'
import { createStory, deleteStory, recordStoryView } from './stories-store'
import {
  createMemberReport,
  createReport,
  createStoryReport,
  resolveReport,
} from './reports-store'
import {
  normalizeMediaIds,
  POST_MEDIA_IMAGE_MAX,
  isPostAudience,
  type PostAudience,
} from './posts'

export type SocialFeedActionState = {
  error?: string
  ok?: boolean
  postId?: string
}

const COMPOSER_AUDIENCES: readonly PostAudience[] = [
  'only_me',
  'friends',
  'public',
  'group',
]

function parseMediaIdsJson(raw: FormDataEntryValue | null): string[] | { error: string } {
  if (raw == null || raw === '') return []
  const text = String(raw).trim()
  if (!text) return []
  try {
    const parsed = JSON.parse(text) as unknown
    if (!Array.isArray(parsed)) return { error: 'Choose valid media.' }
    const ids = normalizeMediaIds(
      parsed.filter((v): v is string => typeof v === 'string'),
    )
    if (ids.length > POST_MEDIA_IMAGE_MAX) {
      return { error: `You can attach up to ${POST_MEDIA_IMAGE_MAX} images, or one video.` }
    }
    return ids
  } catch {
    return { error: 'Choose valid media.' }
  }
}

/**
 * Composer on /feed. Empty body refused unless media is attached.
 * Unknown mediaId refused. Group audience lists groups the author owns.
 */
export async function createTextPostAction(
  _prev: SocialFeedActionState,
  formData: FormData,
): Promise<SocialFeedActionState> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await getAppSession()
  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!userId) return { error: 'Sign in to post.' }

  const rateLimited = await socialWriteRateLimited(userId)
  if (rateLimited) return { error: rateLimited }

  const rawBody = String(formData.get('body') ?? '')
  const body = sanitizeRichHtml(rawBody).trim() || rawBody.trim()

  const audienceRaw = String(formData.get('audience') ?? 'friends').trim() || 'friends'
  if (!isPostAudience(audienceRaw) || !COMPOSER_AUDIENCES.includes(audienceRaw)) {
    return { error: 'Choose a valid audience.' }
  }

  const groupId = String(formData.get('groupId') ?? '').trim() || null
  if (audienceRaw === 'group') {
    if (!groupId) return { error: 'Choose a group you own.' }
    const owned = await listOwnedGroups(userId)
    if (!owned.some((g) => g.id === groupId)) {
      return { error: 'Choose a group you own.' }
    }
  }

  const challengeLengthRaw = String(formData.get('challengeLengthDays') ?? '').trim()
  if (challengeLengthRaw) {
    if (audienceRaw === 'group') {
      return { error: 'A challenge uses a personal audience.' }
    }
    const lengthDays = Number(challengeLengthRaw)
    const acceptWindowHours = Number(
      String(formData.get('challengeAcceptWindowHours') ?? '').trim(),
    )
    const mediaId = String(formData.get('challengeMediaId') ?? '').trim() || null
    const created = await createChallenge({
      creatorUserId: userId,
      body,
      audience: audienceRaw,
      mediaId,
      lengthDays,
      acceptWindowHours,
    })
    if (!created.ok) {
      if (created.reason === 'disabled') {
        return { error: 'Challenges are turned off in Social settings.' }
      }
      if (created.reason === 'invalid_timing') {
        return { error: 'That challenge length does not cover the accept window.' }
      }
      if (created.reason === 'banned') return { error: 'You cannot post while banned.' }
      if (created.reason === 'unknown_media') {
        return { error: 'Choose media you uploaded yourself.' }
      }
      if (created.reason === 'audience_too_wide') {
        return { error: 'That file cannot be attached to a wider audience.' }
      }
      return { error: 'Could not create the challenge.' }
    }
    revalidateComposerPath('/feed')
    revalidateComposerPath(`/feed/post/${created.post.id}`)
    return { ok: true, postId: created.post.id }
  }

  const linkUrl = String(formData.get('linkUrl') ?? '').trim()
  if (linkUrl) {
    const linkResult = await createLinkPost({
      authorUserId: userId,
      url: linkUrl,
      body,
      audience: audienceRaw,
      groupId: audienceRaw === 'group' ? groupId : null,
    })
    if (!linkResult.ok) {
      if (linkResult.reason === 'private_address') {
        return { error: 'That link points at a private or internal address.' }
      }
      if (linkResult.reason === 'invalid') return { error: 'Enter a valid http(s) link.' }
      if (linkResult.reason === 'invalid_audience') return { error: 'Choose a valid audience.' }
      if (linkResult.reason === 'group_required') return { error: 'Choose a group you own.' }
      if (linkResult.reason === 'banned') return { error: 'You cannot post while banned.' }
      if (linkResult.reason === 'blocked_word') return { error: 'That post is not allowed.' }
      return { error: 'Could not create the link post.' }
    }
    revalidateComposerPath('/feed')
    if (groupId) revalidateComposerPath(`/feed/g`)
    return { ok: true, postId: linkResult.post.id }
  }

  const placeLabel = String(formData.get('placeLabel') ?? '').trim()
  if (placeLabel) {
    const checkinResult = await createCheckinPost({
      authorUserId: userId,
      placeLabel,
      body,
      audience: audienceRaw,
      groupId: audienceRaw === 'group' ? groupId : null,
    })
    if (!checkinResult.ok) {
      if (checkinResult.reason === 'empty_label') {
        return { error: 'Enter a place label for the check-in.' }
      }
      if (checkinResult.reason === 'invalid_audience') {
        return { error: 'Choose a valid audience.' }
      }
      if (checkinResult.reason === 'group_required') {
        return { error: 'Choose a group you own.' }
      }
      if (checkinResult.reason === 'banned') {
        return { error: 'You cannot post while banned.' }
      }
      return { error: 'Could not create the check-in.' }
    }
    revalidateComposerPath('/feed')
    if (groupId) revalidateComposerPath(`/feed/g`)
    return { ok: true, postId: checkinResult.post.id }
  }

  const pollOptionsRaw = String(formData.get('pollOptions') ?? '').trim()
  if (pollOptionsRaw) {
    const options = splitPollOptionInput(pollOptionsRaw)
    if (options.length < POLL_OPTIONS_MIN || options.length > POLL_OPTIONS_MAX) {
      return {
        error: `A poll needs ${POLL_OPTIONS_MIN}–${POLL_OPTIONS_MAX} options.`,
      }
    }
    const pollResult = await createPollPost({
      authorUserId: userId,
      body,
      options,
      audience: audienceRaw,
      groupId: audienceRaw === 'group' ? groupId : null,
    })
    if (!pollResult.ok) {
      if (pollResult.reason === 'invalid') {
        return {
          error: `A poll needs ${POLL_OPTIONS_MIN}–${POLL_OPTIONS_MAX} distinct options.`,
        }
      }
      if (pollResult.reason === 'invalid_audience') {
        return { error: 'Choose a valid audience.' }
      }
      if (pollResult.reason === 'group_required') {
        return { error: 'Choose a group you own.' }
      }
      if (pollResult.reason === 'banned') {
        return { error: 'You cannot post while banned.' }
      }
      return { error: 'Could not create the poll.' }
    }
    revalidateComposerPath('/feed')
    if (groupId) revalidateComposerPath(`/feed/g`)
    return { ok: true, postId: pollResult.post.id }
  }

  const mediaParsed = parseMediaIdsJson(formData.get('mediaIdsJson'))
  if ('error' in mediaParsed) return { error: mediaParsed.error }
  const mediaIds = mediaParsed

  for (const mediaId of mediaIds) {
    if (!(await memberOwnsMedia(userId, mediaId))) {
      return { error: 'Choose media you uploaded yourself.' }
    }
  }

  const result = await createPost({
    authorUserId: userId,
    body,
    audience: audienceRaw,
    groupId: audienceRaw === 'group' ? groupId : null,
    mediaIds,
  })
  if (!result.ok) {
    if (result.reason === 'empty_body') return { error: 'Write something or add a photo before posting.' }
    if (result.reason === 'invalid_audience') return { error: 'Choose a valid audience.' }
    if (result.reason === 'group_required') return { error: 'Choose a group you own.' }
    if (result.reason === 'unknown_media') return { error: 'That media is missing from the library.' }
    if (result.reason === 'invalid_media_mix') {
      return { error: 'Use many images or one video — not both.' }
    }
    if (result.reason === 'audience_too_wide') {
      return { error: 'That file cannot be attached to a wider audience.' }
    }
    if (result.reason === 'banned') return { error: 'You cannot post while banned.' }
    if (result.reason === 'disabled_kind') {
      return { error: 'That post type is turned off in Social settings.' }
    }
    return { error: 'Could not create the post.' }
  }

  revalidateComposerPath('/feed')
  if (groupId) revalidateComposerPath(`/feed/g`)
  return { ok: true, postId: result.post.id }
}

export type SocialChallengeActionState = {
  error?: string
  ok?: boolean
}

async function loadChallengeInteract(
  actorUserId: string,
  otherUserId: string,
) {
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

function challengeActionError(reason: string): string {
  if (reason === 'disabled') return 'Challenges are turned off in Social settings.'
  if (reason === 'not_found' || reason === 'cannot_view') {
    return 'That challenge is not available.'
  }
  if (reason === 'not_friends') return 'Invite an accepted friend.'
  if (reason === 'blocked' || reason === 'cannot_interact') {
    return 'You cannot do that on this challenge.'
  }
  if (reason === 'already_invited') return 'That friend is already on this challenge.'
  if (reason === 'invite_cap') return 'This challenge is at the invite cap.'
  if (reason === 'locked') return 'This challenge is closed for that action.'
  if (reason === 'not_invited') return 'You do not have an open invite on this challenge.'
  if (reason === 'not_accepted') return 'Accept the challenge before you submit an entry.'
  if (reason === 'unknown_media') return 'Choose media you uploaded yourself.'
  if (reason === 'audience_too_wide') {
    return 'That file cannot be attached to a wider audience.'
  }
  if (reason === 'entrant_cannot_like') return 'Entrants cannot like this challenge.'
  if (reason === 'banned') return 'You cannot do that while banned.'
  return 'Could not update the challenge.'
}

/** Creator, or Social staff, invites an accepted friend. 1.0 allows more than one. */
export async function inviteToChallengeAction(
  _prev: SocialChallengeActionState,
  formData: FormData,
): Promise<SocialChallengeActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const challengeId = String(formData.get('challengeId') ?? '').trim()
  const inviteeUserId = String(formData.get('inviteeUserId') ?? '').trim()
  if (!challengeId || !inviteeUserId) return { error: 'Choose a friend to invite.' }

  const challenge = await findChallengeById(challengeId)
  if (!challenge) return { error: 'That challenge is not available.' }
  const canManagePosts = await viewerMayModerateSocialContent(gate.userId)
  const friends = await areFriends(challenge.creatorUserId, inviteeUserId)
  const interact = await loadChallengeInteract(challenge.creatorUserId, inviteeUserId)
  const result = await inviteToChallengeNotifying({
    challengeId,
    actorUserId: gate.userId,
    inviteeUserId,
    areFriends: friends,
    interact,
    canManagePosts,
  })
  if (!result.ok) return { error: challengeActionError(result.reason) }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  refreshCurrentRoute()
  return { ok: true }
}

/** Challenged friend accepts an invite. */
export async function acceptChallengeAction(
  _prev: SocialChallengeActionState,
  formData: FormData,
): Promise<SocialChallengeActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const challengeId = String(formData.get('challengeId') ?? '').trim()
  if (!challengeId) return { error: 'Choose a challenge.' }
  const result = await acceptChallenge({
    challengeId,
    actorUserId: gate.userId,
  })
  if (!result.ok) return { error: challengeActionError(result.reason) }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  refreshCurrentRoute()
  return { ok: true }
}

/** Challenged friend declines an invite. */
export async function declineChallengeAction(
  _prev: SocialChallengeActionState,
  formData: FormData,
): Promise<SocialChallengeActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const challengeId = String(formData.get('challengeId') ?? '').trim()
  if (!challengeId) return { error: 'Choose a challenge.' }
  const result = await declineChallenge({
    challengeId,
    actorUserId: gate.userId,
  })
  if (!result.ok) return { error: challengeActionError(result.reason) }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  refreshCurrentRoute()
  return { ok: true }
}

/** Accepted entrant submits entry media. */
export async function submitChallengeEntryAction(
  _prev: SocialChallengeActionState,
  formData: FormData,
): Promise<SocialChallengeActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const challengeId = String(formData.get('challengeId') ?? '').trim()
  const mediaId = String(formData.get('mediaId') ?? '').trim()
  if (!challengeId) return { error: 'Choose a challenge.' }
  if (!mediaId) return { error: 'Add a photo or video for your entry.' }
  const result = await submitChallengeEntry({
    challengeId,
    actorUserId: gate.userId,
    mediaId,
  })
  if (!result.ok) return { error: challengeActionError(result.reason) }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  refreshCurrentRoute()
  return { ok: true }
}

/** Spectator like on a challenge entry. Entrants are refused. */
export async function likeChallengeEntryAction(
  _prev: SocialChallengeActionState,
  formData: FormData,
): Promise<SocialChallengeActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const challengeId = String(formData.get('challengeId') ?? '').trim()
  const entryId = String(formData.get('entryId') ?? '').trim()
  if (!challengeId || !entryId) return { error: 'Choose a challenge entry.' }

  const challenge = await findChallengeById(challengeId)
  if (!challenge) return { error: 'That challenge is not available.' }
  const { findPost, canViewerSeePost } = await import('./posts-store')
  const post = await findPost(challenge.postId)
  if (!post || !(await canViewerSeePost(gate.userId, post))) {
    return { error: 'That challenge is not available.' }
  }
  const interact = await loadChallengeInteract(gate.userId, challenge.creatorUserId)
  const result = await setChallengeLikeInDb({
    challengeId,
    actorUserId: gate.userId,
    entryId,
    interact,
  })
  if (!result.ok) return { error: challengeActionError(result.reason) }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  refreshCurrentRoute()
  return { ok: true }
}

/** Author or Social staff (admin / dev) edits a post body. */
export async function editPostAction(
  _prev: SocialFeedActionState,
  formData: FormData,
): Promise<SocialFeedActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Choose a post.' }
  const rawBody = String(formData.get('body') ?? '')
  const body = sanitizeRichHtml(rawBody).trim() || rawBody.trim()

  const canManagePosts = await viewerMayModerateSocialContent(gate.userId)
  const { editPost } = await import('./posts-store')
  const result = await editPost(
    {
      actorUserId: gate.userId,
      postId,
      body,
    },
    { canManagePosts },
  )
  if (!result.ok) {
    if (result.reason === 'not_author') return { error: 'You can only edit your own posts.' }
    if (result.reason === 'empty_body') return { error: 'Write something first.' }
    if (result.reason === 'poll_closed') return { error: 'That poll is closed.' }
    if (result.reason === 'not_found') return { error: 'That post is no longer there.' }
    if (result.reason === 'banned') return { error: 'You cannot post while banned.' }
    if (result.reason === 'blocked_word') return { error: 'That post is not allowed.' }
    return { error: 'Could not save the post.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  return { ok: true, postId }
}

/** Author or Social staff (admin / dev) deletes a post. */
export async function deletePostAction(
  _prev: SocialFeedActionState,
  formData: FormData,
): Promise<SocialFeedActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Choose a post.' }

  const canManagePosts = await viewerMayModerateSocialContent(gate.userId)
  const { findPost } = await import('./posts-store')
  const post = await findPost(postId)
  const isGroupModerator = Boolean(
    post?.groupId && (await isUserGroupModerator(gate.userId, post.groupId)),
  )
  const { deletePost } = await import('./posts-store')
  const result = await deletePost(
    {
      actorUserId: gate.userId,
      postId,
    },
    { canManagePosts, isGroupModerator },
  )
  if (!result.ok) {
    if (result.reason === 'not_author') return { error: 'You can only delete your own posts.' }
    if (result.reason === 'not_found') return { error: 'That post is no longer there.' }
    return { error: 'Could not delete the post.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  return { ok: true, postId }
}

/** Author or Social staff (admin / dev) changes who can see a post. */
export async function setPostAudienceAction(
  _prev: SocialFeedActionState,
  formData: FormData,
): Promise<SocialFeedActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const postId = String(formData.get('postId') ?? '').trim()
  const audienceRaw = String(formData.get('audience') ?? '').trim()
  const groupId = String(formData.get('groupId') ?? '').trim() || null
  if (!postId) return { error: 'Choose a post.' }
  if (!isPostAudience(audienceRaw) || !COMPOSER_AUDIENCES.includes(audienceRaw)) {
    return { error: 'Choose who can see this.' }
  }

  const canManagePosts = await viewerMayModerateSocialContent(gate.userId)
  if (audienceRaw === 'group') {
    if (!groupId) return { error: 'Choose a group you own.' }
    const actorOwned = await listOwnedGroups(gate.userId)
    if (actorOwned.some((group) => group.id === groupId)) {
      /* ok — actor owns the group */
    } else if (canManagePosts) {
      const { findPost } = await import('./posts-store')
      const post = await findPost(postId)
      const authorOwned = post ? await listOwnedGroups(post.authorUserId) : []
      if (!authorOwned.some((group) => group.id === groupId)) {
        return { error: 'Choose a group you own.' }
      }
    } else {
      return { error: 'Choose a group you own.' }
    }
  }

  const { setPostAudience } = await import('./posts-store')
  const result = await setPostAudience(
    {
      actorUserId: gate.userId,
      postId,
      audience: audienceRaw,
      groupId,
    },
    { canManagePosts },
  )
  if (!result.ok) {
    if (result.reason === 'not_author') return { error: 'You can only change your own posts.' }
    if (result.reason === 'invalid_audience' || result.reason === 'group_required') {
      return { error: 'Choose who can see this.' }
    }
    if (result.reason === 'audience_too_wide') {
      return { error: 'That file cannot be attached to a wider audience.' }
    }
    if (result.reason === 'group_hold') {
      return { error: 'This post is waiting for group approval. Audience cannot change yet.' }
    }
    if (result.reason === 'group_moderator_hidden') {
      return { error: 'This post was hidden by a group moderator. Audience cannot change.' }
    }
    return { error: 'Could not update who can see this.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  return { ok: true, postId }
}

/** Share another post onto the feed (optional comment). */
export async function createSharePostAction(
  _prev: SocialFeedActionState,
  formData: FormData,
): Promise<SocialFeedActionState> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await getAppSession()
  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!userId) return { error: 'Sign in to share.' }

  const rateLimited = await socialWriteRateLimited(userId)
  if (rateLimited) return { error: rateLimited }

  const sharedPostId = String(formData.get('sharedPostId') ?? '').trim()
  if (!sharedPostId) return { error: 'Choose a post to share.' }

  const rawBody = String(formData.get('body') ?? '')
  const body = sanitizeRichHtml(rawBody).trim() || rawBody.trim()
  const audienceRaw = String(formData.get('audience') ?? 'friends').trim() || 'friends'
  if (!isPostAudience(audienceRaw) || !COMPOSER_AUDIENCES.includes(audienceRaw)) {
    return { error: 'Choose a valid audience.' }
  }

  const result = await createSharePost({
    authorUserId: userId,
    sharedPostId,
    body,
    audience: audienceRaw,
  })
  if (!result.ok) {
    if (result.reason === 'share_forbidden') {
      return { error: 'Challenge posts cannot be shared.' }
    }
    if (result.reason === 'blocked' || result.reason === 'cannot_interact') {
      return { error: 'You cannot share this post.' }
    }
    if (result.reason === 'cannot_view' || result.reason === 'not_found') {
      return { error: 'That post is not available.' }
    }
    if (result.reason === 'audience_too_wide') {
      return { error: 'That share would show the post to more people than the original allows.' }
    }
    if (result.reason === 'banned') return { error: 'You cannot share while banned.' }
    if (result.reason === 'blocked_word') return { error: 'That post is not allowed.' }
    return { error: 'Could not share the post.' }
  }

  revalidateComposerPath('/feed')
  return { ok: true, postId: result.post.id }
}

export type SocialGroupActionState = {
  error?: string
  ok?: boolean
  groupId?: string
  postId?: string
  slug?: string
}

/** Create a group from `/feed/groups`. */
export async function createGroupAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const name = String(formData.get('name') ?? '').trim()
  const categoryId = String(formData.get('categoryId') ?? '').trim()
  const description = String(formData.get('description') ?? '').trim()
  const formDefinitionId = String(formData.get('formDefinitionId') ?? '').trim() || null
  if (!name) return { error: 'Name your group.' }
  if (!categoryId) return { error: 'Choose a category.' }

  const { loadSocialModuleSettings } = await import('./settings')
  const { actorMayCreateSocialEntity } = await import('./pack-settings')
  const pack = await loadSocialModuleSettings()
  const visibilityRaw =
    String(formData.get('visibility') ?? '').trim() ||
    pack.settings.defaultGroupJoinRule ||
    'open'
  const staff = await requireAdminArea('admin.social', 'manage')
  const canCreate = actorMayCreateSocialEntity(
    pack.settings.groupWhoCanCreate,
    Boolean(staff?.user?.id),
  )

  const result = await createGroup(
    {
      name,
      categoryId,
      visibility: visibilityRaw,
      ownerUserId: gate.userId,
      description,
      formDefinitionId,
    },
    { canCreate },
  )
  if (!result.ok) {
    if (result.reason === 'slug_taken') return { error: 'That group URL is taken.' }
    if (result.reason === 'not_found') return { error: 'Choose a valid category.' }
    if (result.reason === 'banned') return { error: 'You cannot create a group while banned.' }
    if (result.reason === 'disabled') return { error: 'Groups are turned off.' }
    if (result.reason === 'not_allowed') {
      return { error: 'Only staff can create groups.' }
    }
    return { error: 'Could not create the group.' }
  }

  revalidatePath('/feed/groups')
  return { ok: true, groupId: result.group.id, slug: result.group.slug }
}

function groupWizardActionError(reason: string): string {
  switch (reason) {
    case 'email_unverified':
      return 'Verify your email before creating a group.'
    case 'draft_cap':
      return 'You already have the maximum number of group drafts.'
    case 'unknown_category':
    case 'not_found':
      return 'Choose a valid category.'
    case 'name_taken':
      return 'That group name is taken.'
    case 'invalid_visibility':
      return 'Choose a join visibility.'
    case 'not_draft':
      return 'That group is not a draft.'
    case 'not_owner':
      return 'Only the group owner can do that.'
    case 'banned':
      return 'You cannot create a group while banned.'
    case 'disabled':
      return 'Groups are turned off.'
    case 'not_allowed':
      return 'Only staff can create groups.'
    default:
      return 'Could not update the group.'
  }
}

async function groupDraftWriteGate(): Promise<
  | { ok: true; userId: string }
  | { ok: false; error: string }
> {
  return requireSocialMemberWrite()
}

/** Create a group draft (wizard). Verified email + pack caps required. */
export async function createGroupDraftAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await groupDraftWriteGate()
  if (!gate.ok) return { error: gate.error }

  const session = await getAppSession()
  const sessionVerified = Boolean(
    (session?.user as { emailVerified?: boolean } | undefined)?.emailVerified,
  )
  const emailVerified = sessionVerified || (await userEmailIsVerified(gate.userId))

  const name = String(formData.get('name') ?? '').trim()
  const description = String(formData.get('description') ?? '').trim()
  const categoryId = String(formData.get('categoryId') ?? '').trim()
  const coverMediaId = String(formData.get('coverMediaId') ?? '').trim() || null
  const visibility = String(formData.get('visibility') ?? '').trim() || undefined
  if (!name) return { error: 'Name your group.' }
  if (!categoryId) return { error: 'Choose a category.' }

  const { loadSocialModuleSettings } = await import('./settings')
  const { actorMayCreateSocialEntity } = await import('./pack-settings')
  const pack = await loadSocialModuleSettings()
  const staff = await requireAdminArea('admin.social', 'manage')
  const canCreate = actorMayCreateSocialEntity(
    pack.settings.groupWhoCanCreate,
    Boolean(staff?.user?.id),
  )

  const result = await createGroupDraft(
    {
      ownerUserId: gate.userId,
      name,
      description,
      categoryId,
      coverMediaId,
      visibility,
    },
    { emailVerified, canCreate },
  )
  if (!result.ok) return { error: groupWizardActionError(result.reason) }

  revalidatePath('/feed/groups')
  return { ok: true, groupId: result.group.id, slug: result.group.slug }
}

/** Update a group draft (owner or Social staff). */
export async function updateGroupDraftAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await groupDraftWriteGate()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  if (!groupId) return { error: 'Missing group.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const patch: {
    groupId: string
    actorUserId: string
    categoryId?: string
    name?: string
    description?: string
    coverMediaId?: string | null
    visibility?: string
  } = { groupId, actorUserId: gate.userId }

  if (formData.has('categoryId')) {
    patch.categoryId = String(formData.get('categoryId') ?? '')
  }
  if (formData.has('name')) {
    patch.name = String(formData.get('name') ?? '')
  }
  if (formData.has('description')) {
    patch.description = String(formData.get('description') ?? '')
  }
  if (formData.has('coverMediaId')) {
    patch.coverMediaId = String(formData.get('coverMediaId') ?? '').trim() || null
  }
  if (formData.has('visibility')) {
    patch.visibility = String(formData.get('visibility') ?? '')
  }

  const result = await updateGroupDraft(patch, { staffOverride })
  if (!result.ok) return { error: groupWizardActionError(result.reason) }

  revalidatePath('/feed/groups')
  return { ok: true, groupId: result.group.id, slug: result.group.slug }
}

/** Activate a group draft. Team / association need the rank step first. */
export async function activateGroupAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await groupDraftWriteGate()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  if (!groupId) return { error: 'Missing group.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await activateGroup(
    { groupId, actorUserId: gate.userId },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'not_allowed') {
      return { error: 'Finish the rank step before creating this team or association.' }
    }
    return { error: groupWizardActionError(result.reason) }
  }

  revalidatePath('/feed/groups')
  revalidatePath(`/feed/g/${result.group.slug}`)
  return { ok: true, groupId: result.group.id, slug: result.group.slug }
}

/** Team / association last action: keep the group as a draft. */
export async function saveGroupDraftAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  return updateGroupDraftAction(_prev, formData)
}

/** Owner / admin / Social staff set or clear the group cover (+ pan/zoom frame). */
export async function setGroupCoverAction(
  _prev: SocialFeedActionState,
  formData: FormData,
): Promise<SocialFeedActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  if (!groupId) return { error: 'Missing group.' }
  const coverMediaId = String(formData.get('coverMediaId') ?? '').trim() || null
  const { normalizeImageFrame, parseImageFrameJson } = await import(
    '@/modules/media/api.server'
  )
  const coverFrame = coverMediaId
    ? parseImageFrameJson(formData.get('coverFrameJson'))
    : null
  if (coverMediaId && !(await memberOwnsMedia(gate.userId, coverMediaId))) {
    return { error: 'Choose a photo you uploaded.' }
  }

  const staff = await viewerMayModerateSocialContent(gate.userId)
  const result = await setGroupCover({
    groupId,
    actorUserId: gate.userId,
    coverMediaId,
    coverFrame: coverMediaId ? normalizeImageFrame(coverFrame) : null,
    staffOverride: staff,
  })
  if (!result.ok) {
    if (result.reason === 'not_admin') return { error: 'Only group managers can edit the cover.' }
    if (result.reason === 'not_found') return { error: 'Group not found.' }
    return { error: 'Could not update the cover.' }
  }

  revalidatePath('/feed/groups')
  revalidatePath(`/feed/g/${result.group.slug}`)
  return { ok: true }
}

/** Join or request join from `/feed/g/[slug]`. */
export async function joinGroupAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  if (!groupId) return { error: 'Missing group.' }

  const result = await joinGroup(groupId, gate.userId)
  if (!result.ok) {
    if (result.reason === 'already_member') return { error: 'You are already a member.' }
    if (result.reason === 'banned') return { error: 'You cannot join while banned.' }
    if (result.reason === 'disabled') return { error: 'Groups are turned off.' }
    if (result.reason === 'member_cap') return { error: 'This group is full.' }
    if (result.reason === 'invite_only') return { error: 'This group is invite only.' }
    return { error: 'Could not join the group.' }
  }

  revalidatePath('/feed/groups')
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Accept a group invite. */
export async function acceptGroupInviteAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  if (!groupId) return { error: 'Missing group.' }

  const result = await acceptGroupInvite(groupId, gate.userId)
  if (!result.ok) {
    if (result.reason === 'not_invited') return { error: 'No invite to accept.' }
    if (result.reason === 'banned') return { error: 'You cannot join while banned.' }
    if (result.reason === 'member_cap') return { error: 'This group is full.' }
    return { error: 'Could not accept the invite.' }
  }

  revalidatePath('/feed/groups')
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Leave a group. Owner must transfer or delete first. Banned members may still leave. */
export async function leaveGroupAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  if (!groupId) return { error: 'Missing group.' }

  const result = await leaveGroup(groupId, gate.userId)
  if (!result.ok) {
    if (result.reason === 'not_member') return { error: 'You are not a member of this group.' }
    if (result.reason === 'protected_member') {
      return { error: 'Transfer or delete the group before leaving.' }
    }
    if (result.reason === 'not_found') return { error: 'Group not found.' }
    return { error: 'Could not leave the group.' }
  }

  revalidatePath('/feed/groups')
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Invitee declines a group invite. Missing invite is refused. */
export async function declineGroupInviteAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  if (!groupId) return { error: 'Missing group.' }

  const result = await declineGroupInvite(groupId, gate.userId)
  if (!result.ok) {
    if (result.reason === 'not_invited') return { error: 'No invite to decline.' }
    if (result.reason === 'already_member') return { error: 'You are already a member.' }
    if (result.reason === 'not_found') return { error: 'Group not found.' }
    return { error: 'Could not decline the invite.' }
  }

  revalidatePath('/feed/groups')
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Approve a closed-group join request (owner / admin / manage-members rank / staff). */
export async function approveGroupJoinAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const targetUserId = String(formData.get('targetUserId') ?? '').trim()
  if (!groupId || !targetUserId) return { error: 'Choose a request to approve.' }

  const staffCanManageMembers = await viewerMayModerateSocialContent(gate.userId)
  const result = await approveGroupJoinRequest(
    {
      groupId,
      actorUserId: gate.userId,
      targetUserId,
    },
    { staffCanManageMembers },
  )
  if (!result.ok) {
    if (result.reason === 'not_allowed') {
      return { error: 'Not allowed to approve join requests.' }
    }
    if (result.reason === 'banned') return { error: 'You cannot approve while banned.' }
    if (result.reason === 'already_member') return { error: 'They are already a member.' }
    if (result.reason === 'not_requested') return { error: 'No pending join request.' }
    if (result.reason === 'member_cap') return { error: 'This group is full.' }
    if (result.reason === 'self') return { error: 'You cannot approve your own request.' }
    return { error: 'Could not approve the request.' }
  }

  revalidatePath('/feed/groups')
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Decline a closed-group join request — clears so they can ask again. */
export async function declineGroupJoinAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const targetUserId = String(formData.get('targetUserId') ?? '').trim()
  if (!groupId || !targetUserId) return { error: 'Choose a request to decline.' }

  const staffCanManageMembers = await viewerMayModerateSocialContent(gate.userId)
  const result = await declineGroupJoinRequest(
    {
      groupId,
      actorUserId: gate.userId,
      targetUserId,
    },
    { staffCanManageMembers },
  )
  if (!result.ok) {
    if (result.reason === 'not_allowed') {
      return { error: 'Not allowed to decline join requests.' }
    }
    if (result.reason === 'banned') return { error: 'You cannot decline while banned.' }
    if (result.reason === 'already_member') return { error: 'They are already a member.' }
    if (result.reason === 'not_requested') return { error: 'No pending join request.' }
    if (result.reason === 'self') return { error: 'You cannot decline your own request.' }
    return { error: 'Could not decline the request.' }
  }

  revalidatePath('/feed/groups')
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Invite a member (owner/admin). Mail failure does not roll back. */
export async function inviteToGroupAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const inviteeUserId = String(formData.get('inviteeUserId') ?? '').trim()
  if (!groupId || !inviteeUserId) return { error: 'Choose a member to invite.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await inviteToGroupNotifying(
    {
      groupId,
      actorUserId: gate.userId,
      inviteeUserId,
    },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'blocked') return { error: 'You cannot invite this member.' }
    if (result.reason === 'cannot_interact' || result.reason === 'banned') {
      return { error: 'You cannot invite this member.' }
    }
    if (result.reason === 'already_member') return { error: 'They are already a member.' }
    if (result.reason === 'not_admin') return { error: 'Only owners and admins can invite.' }
    if (result.reason === 'self') return { error: 'You cannot invite yourself.' }
    return { error: 'Could not send the invite.' }
  }

  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Wall composer — any active member may post. */
export async function createGroupWallPostAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  if (!groupId) return { error: 'Missing group.' }
  if (!(await isUserActiveGroupMember({ userId: gate.userId, groupId }))) {
    return { error: 'Join the group to post on the wall.' }
  }

  const rawBody = String(formData.get('body') ?? '')
  const body = sanitizeRichHtml(rawBody).trim() || rawBody.trim()

  const result = await createGroupWallPostInDb({
    authorUserId: gate.userId,
    groupId,
    body,
  })
  if (!result.ok) {
    if (result.reason === 'empty_body') return { error: 'Write something before posting.' }
    if (result.reason === 'banned') return { error: 'You cannot post while banned.' }
    if (result.reason === 'blocked_word') return { error: 'That post is not allowed.' }
    if (result.reason === 'disabled_kind') {
      return { error: 'That post type is turned off in Social settings.' }
    }
    if (result.reason === 'admins_only') {
      return { error: 'Only owners and admins can post on this wall.' }
    }
    return { error: 'Could not create the post.' }
  }

  revalidateComposerPath('/feed')
  revalidateComposerPath('/feed/g')
  return { ok: true, groupId, postId: result.post.id }
}

async function groupHoldGates(userId: string, postId: string) {
  const { findPost } = await import('./posts-store')
  const post = await findPost(postId)
  const canManagePosts = await viewerMayModerateSocialContent(userId)
  const isGroupModerator = Boolean(
    post?.groupId && (await isUserGroupModerator(userId, post.groupId)),
  )
  return { post, gates: { isGroupModerator, canManagePosts } }
}

/** Group moderator or Social staff: approve a group-held wall post. */
export async function approveGroupHoldAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }
  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Choose a post.' }
  const { gates } = await groupHoldGates(gate.userId, postId)
  const { approveGroupHold } = await import('./posts-store')
  const result = await approveGroupHold(
    { actorUserId: gate.userId, postId },
    gates,
  )
  if (!result.ok) {
    if (result.reason === 'cannot_manage') {
      return { error: 'Only group moderators can approve this post.' }
    }
    return { error: 'Could not approve the post.' }
  }
  revalidateComposerPath('/feed')
  revalidateComposerPath('/feed/g')
  return { ok: true, postId }
}

/** Group moderator or Social staff: reject a group-held wall post. */
export async function rejectGroupHoldAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }
  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Choose a post.' }
  const { gates } = await groupHoldGates(gate.userId, postId)
  const { rejectGroupHold } = await import('./posts-store')
  const result = await rejectGroupHold(
    { actorUserId: gate.userId, postId },
    gates,
  )
  if (!result.ok) {
    if (result.reason === 'cannot_manage') {
      return { error: 'Only group moderators can reject this post.' }
    }
    return { error: 'Could not reject the post.' }
  }
  revalidateComposerPath('/feed')
  revalidateComposerPath('/feed/g')
  return { ok: true, postId }
}

/** Group moderator or Social staff: hide another member’s wall post. */
export async function hideGroupWallPostAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }
  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Choose a post.' }
  const { gates } = await groupHoldGates(gate.userId, postId)
  const { hideGroupWallPost } = await import('./posts-store')
  const result = await hideGroupWallPost(
    { actorUserId: gate.userId, postId },
    gates,
  )
  if (!result.ok) {
    if (result.reason === 'cannot_manage') {
      return { error: 'Only group moderators can hide this post.' }
    }
    return { error: 'Could not hide the post.' }
  }
  revalidateComposerPath('/feed')
  revalidateComposerPath('/feed/g')
  return { ok: true, postId }
}

/** Group moderator or Social staff: restore a group-moderator hide. */
export async function restoreGroupModeratorHideAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }
  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Choose a post.' }
  const { gates } = await groupHoldGates(gate.userId, postId)
  const { restoreGroupModeratorHide } = await import('./posts-store')
  const result = await restoreGroupModeratorHide(
    { actorUserId: gate.userId, postId },
    gates,
  )
  if (!result.ok) {
    if (result.reason === 'cannot_manage') {
      return { error: 'Only group moderators can restore this post.' }
    }
    return { error: 'Could not restore the post.' }
  }
  revalidateComposerPath('/feed')
  revalidateComposerPath('/feed/g')
  return { ok: true, postId }
}

function rankFlagsFromForm(formData: FormData) {
  return {
    canSetRank: formData.get('canSetRank') === 'on',
    assignableRankIds: formData
      .getAll('assignableRankIds')
      .map((value) => String(value).trim())
      .filter(Boolean),
    canRecruit: formData.get('canRecruit') === 'on',
    canRemoveMember: formData.get('canRemoveMember') === 'on',
    canAnnounce: formData.get('canAnnounce') === 'on',
    canSetSticky: formData.get('canSetSticky') === 'on',
    canModerateGroup: formData.get('canModerateGroup') === 'on',
    canCreateAlbums: formData.get('canCreateAlbums') === 'on',
    canManageDocuments: formData.get('canManageDocuments') === 'on',
    canManageCalendar: formData.get('canManageCalendar') === 'on',
    canManageMembers:
      formData.get('canRecruit') === 'on' ||
      formData.get('canRemoveMember') === 'on' ||
      formData.get('canManageMembers') === 'on',
  }
}

/** Seed the six default ranks when a team or association draft reaches the rank step. */
export async function seedGroupRanksAction(
  groupId: string,
): Promise<SocialGroupActionState & { ranks?: unknown }> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }
  const id = groupId.trim()
  if (!id) return { error: 'Missing group.' }
  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await seedDefaultGroupRanks(
    { groupId: id, actorUserId: gate.userId },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'not_team_tools') {
      return { error: 'Ranks are for team and association groups.' }
    }
    return { error: 'Could not seed ranks.' }
  }
  return { ok: true, groupId: id, ranks: result.ranks }
}

/** Save rank names and flags from the wizard rank step. */
export async function saveGroupWizardRanksAction(
  groupId: string,
  ranks: Array<{
    id: string
    name: string
    canSetRank?: boolean
    assignableRankIds?: string[]
    canRecruit?: boolean
    canRemoveMember?: boolean
    canAnnounce?: boolean
    canSetSticky?: boolean
    canModerateGroup?: boolean
    canCreateAlbums?: boolean
    canManageDocuments?: boolean
    canManageCalendar?: boolean
  }>,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }
  const id = groupId.trim()
  if (!id) return { error: 'Missing group.' }
  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  for (const rank of ranks) {
    const result = await updateGroupRank(
      {
        groupId: id,
        actorUserId: gate.userId,
        rankId: rank.id,
        name: rank.name,
        canSetRank: rank.canSetRank,
        assignableRankIds: rank.assignableRankIds,
        canRecruit: rank.canRecruit,
        canRemoveMember: rank.canRemoveMember,
        canAnnounce: rank.canAnnounce,
        canSetSticky: rank.canSetSticky,
        canModerateGroup: rank.canModerateGroup,
        canCreateAlbums: rank.canCreateAlbums,
        canManageDocuments: rank.canManageDocuments,
        canManageCalendar: rank.canManageCalendar,
      },
      { staffOverride },
    )
    if (!result.ok) return { error: 'Could not save ranks.' }
  }
  revalidatePath('/feed/groups')
  return { ok: true, groupId: id }
}

/** Owner/admin/staff: rename a live group. Slug stays. */
export async function renameGroupAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const name = String(formData.get('name') ?? '').trim()
  if (!groupId) return { error: 'Missing group.' }
  if (!name) return { error: 'Name the group.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await renameGroup(
    { groupId, actorUserId: gate.userId, name },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'name_taken') return { error: 'That group name is taken.' }
    if (result.reason === 'not_admin') return { error: 'Only owners and admins can rename the group.' }
    return { error: 'Could not rename the group.' }
  }
  revalidatePath('/feed/groups')
  revalidatePath(`/feed/g/${result.group.slug}`)
  return { ok: true, groupId, slug: result.group.slug }
}

/** Owner/admin/staff: set wall policy after create. */
export async function setGroupModerationAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const moderation = String(formData.get('moderation') ?? '').trim()
  if (!groupId) return { error: 'Missing group.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await setGroupModeration(
    { groupId, actorUserId: gate.userId, moderation },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'invalid_moderation') {
      return { error: 'Choose a wall policy.' }
    }
    if (result.reason === 'not_allowed') {
      return { error: 'Only owners and admins can change moderation.' }
    }
    return { error: 'Could not update moderation.' }
  }
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Owner/admin/staff: edit a rank name and ACL flags after create. */
export async function updateGroupRankAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const rankId = String(formData.get('rankId') ?? '').trim()
  const name = String(formData.get('name') ?? '').trim()
  if (!groupId || !rankId) return { error: 'Missing rank.' }
  if (!name) return { error: 'Name the rank.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await updateGroupRank(
    {
      groupId,
      actorUserId: gate.userId,
      rankId,
      name,
      ...rankFlagsFromForm(formData),
    },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'not_team_tools') {
      return { error: 'Ranks are for team and association groups.' }
    }
    if (result.reason === 'not_admin') {
      return { error: 'Only owners and admins can edit ranks.' }
    }
    return { error: 'Could not save the rank.' }
  }
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Owner/admin: create a team/association rank. */
export async function createGroupRankAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const name = String(formData.get('name') ?? '').trim()
  if (!groupId || !name) return { error: 'Name the rank.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await createGroupRank(
    {
      groupId,
      actorUserId: gate.userId,
      name,
      ...rankFlagsFromForm(formData),
    },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'not_team_tools') {
      return { error: 'Ranks are for team and association groups.' }
    }
    if (result.reason === 'rank_cap') return { error: 'This group already has 10 ranks.' }
    if (result.reason === 'not_admin') return { error: 'Only owners and admins can add ranks.' }
    return { error: 'Could not create the rank.' }
  }
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Owner/admin: assign a rank to a member. */
export async function assignGroupRankAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const targetUserId = String(formData.get('targetUserId') ?? '').trim()
  const rankId = String(formData.get('rankId') ?? '').trim() || null
  if (!groupId || !targetUserId) return { error: 'Choose a member and rank.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await assignGroupRank(
    {
      groupId,
      actorUserId: gate.userId,
      targetUserId,
      rankId,
    },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'protected_member') return { error: 'Cannot assign a rank to the owner.' }
    if (result.reason === 'self') return { error: 'You cannot assign a rank to yourself.' }
    if (result.reason === 'not_allowed') return { error: 'That rank is outside your set-rank list.' }
    if (result.reason === 'not_admin') return { error: 'Not allowed to assign ranks.' }
    return { error: 'Could not assign the rank.' }
  }
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Owner: promote or demote admin. */
export async function setGroupMemberRoleAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const targetUserId = String(formData.get('targetUserId') ?? '').trim()
  const role = String(formData.get('role') ?? '').trim()
  if (!groupId || !targetUserId || (role !== 'admin' && role !== 'member')) {
    return { error: 'Choose a member and role.' }
  }

  const result = await setGroupMemberRole({
    groupId,
    actorUserId: gate.userId,
    targetUserId,
    role,
  })
  if (!result.ok) {
    if (result.reason === 'not_owner') return { error: 'Only the owner can change admin roles.' }
    if (result.reason === 'protected_member') return { error: 'Cannot change the owner role this way.' }
    return { error: 'Could not update the role.' }
  }
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Remove a member (owner / admin / rank with canManageMembers). */
export async function removeGroupMemberAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const targetUserId = String(formData.get('targetUserId') ?? '').trim()
  if (!groupId || !targetUserId) return { error: 'Choose a member.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await removeGroupMember(
    {
      groupId,
      actorUserId: gate.userId,
      targetUserId,
    },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'protected_member') {
      return { error: 'A rank cannot remove the owner or an admin.' }
    }
    if (result.reason === 'not_allowed') return { error: 'Not allowed to remove members.' }
    if (result.reason === 'self') return { error: 'You cannot remove yourself.' }
    return { error: 'Could not remove the member.' }
  }
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Add a group document (Media bind). */
export async function addGroupDocumentAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const mediaId = String(formData.get('mediaId') ?? '').trim()
  const title = String(formData.get('title') ?? '').trim()
  if (!groupId || !mediaId) return { error: 'Choose a file.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await addGroupDocument(
    {
      groupId,
      actorUserId: gate.userId,
      mediaId,
      title,
    },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'unknown_media') return { error: 'Choose a file you own in Media.' }
    if (result.reason === 'not_allowed') return { error: 'Not allowed to manage documents.' }
    if (result.reason === 'not_team_tools') {
      return { error: 'Documents are for team and association groups.' }
    }
    return { error: 'Could not add the document.' }
  }
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Pin a wall post as sticky. Does not send announcement mail. */
export async function stickyGroupPostAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const postId = String(formData.get('postId') ?? '').trim()
  if (!groupId || !postId) return { error: 'Choose a post.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await stickyGroupPost(
    { groupId, actorUserId: gate.userId, postId },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'not_allowed') return { error: 'Not allowed to sticky this post.' }
    return { error: 'Could not sticky the post.' }
  }
  revalidatePath('/feed/g')
  return { ok: true, groupId, postId }
}

/** Pin a wall post as an announcement; mail soft-fails. */
export async function announceGroupPostAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const postId = String(formData.get('postId') ?? '').trim()
  if (!groupId || !postId) return { error: 'Choose a post.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await announceGroupPostNotifying(
    {
      groupId,
      actorUserId: gate.userId,
      postId,
    },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'not_allowed') return { error: 'Not allowed to announce.' }
    if (result.reason === 'not_team_tools') {
      return { error: 'Announcements are for team and association groups.' }
    }
    return { error: 'Could not announce the post.' }
  }
  revalidatePath('/feed/g')
  return { ok: true, groupId, postId }
}

/** Owner/admin: bind Forms join definition. */
export async function setGroupFormDefinitionAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const formDefinitionId = String(formData.get('formDefinitionId') ?? '').trim() || null
  if (!groupId) return { error: 'Missing group.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await setGroupFormDefinition(
    {
      groupId,
      actorUserId: gate.userId,
      formDefinitionId,
    },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'not_admin') return { error: 'Only owners and admins can set the join form.' }
    if (result.reason === 'not_closed') return { error: 'Join forms are for closed groups.' }
    if (result.reason === 'disabled') return { error: 'Join forms are turned off.' }
    return { error: 'Could not update the join form.' }
  }
  revalidatePath('/feed/g')
  return { ok: true, groupId }
}

/** Only the owner transfers ownership. */
export async function transferGroupAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  const newOwnerUserId = String(formData.get('newOwnerUserId') ?? '').trim()
  if (!groupId || !newOwnerUserId) return { error: 'Choose the new owner.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await transferGroup(
    {
      groupId,
      actorUserId: gate.userId,
      newOwnerUserId,
    },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'not_owner') return { error: 'Only the owner can transfer the group.' }
    if (result.reason === 'blocked' || result.reason === 'cannot_interact') {
      return { error: 'You cannot transfer to this member.' }
    }
    if (result.reason === 'not_member') return { error: 'The new owner must be an active member.' }
    return { error: 'Could not transfer the group.' }
  }
  revalidatePath('/feed/g')
  revalidatePath('/feed/groups')
  return { ok: true, groupId }
}

/** Only the owner deletes the group. */
export async function deleteGroupAction(
  _prev: SocialGroupActionState,
  formData: FormData,
): Promise<SocialGroupActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const groupId = String(formData.get('groupId') ?? '').trim()
  if (!groupId) return { error: 'Missing group.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await deleteGroup(
    { groupId, actorUserId: gate.userId },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'not_owner') return { error: 'Only the owner can delete the group.' }
    return { error: 'Could not delete the group.' }
  }
  revalidatePath('/feed/groups')
  revalidatePath('/feed/g')
  revalidatePath('/feed')
  return { ok: true, groupId }
}

export type SocialPageActionState = {
  error?: string
  ok?: boolean
  pageId?: string
  postId?: string
  slug?: string
  /** Handle claim field feedback (taken / reserved / …). */
  handleAvailability?: string
  handle?: string
  mode?: 'auto' | 'review'
  message?: string
}

export type SocialPageHandleCheckState = {
  error?: string
  ok?: boolean
  availability?: string
  handle?: string
}

/** Create a page from `/feed/pages`. */
export async function createPageAction(
  _prev: SocialPageActionState,
  formData: FormData,
): Promise<SocialPageActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const name = String(formData.get('name') ?? '').trim()
  const description = String(formData.get('description') ?? '').trim()
  if (!name) return { error: 'Name your page.' }

  const { loadSocialModuleSettings } = await import('./settings')
  const { actorMayCreateSocialEntity } = await import('./pack-settings')
  const pack = await loadSocialModuleSettings()
  const staff = await requireAdminArea('admin.social', 'manage')
  const canCreate = actorMayCreateSocialEntity(
    pack.settings.pageWhoCanCreate,
    Boolean(staff?.user?.id),
  )

  // Member create never sets sitePageId — staff link CMS pages from the admin editor.
  const result = await createPage(
    {
      name,
      ownerUserId: gate.userId,
      description,
      sitePageId: null,
    },
    { canCreate },
  )
  if (!result.ok) {
    if (result.reason === 'slug_taken') return { error: 'That page URL is taken.' }
    if (result.reason === 'banned') return { error: 'You cannot create a page while banned.' }
    if (result.reason === 'disabled') return { error: 'Pages are turned off.' }
    if (result.reason === 'not_allowed') {
      return { error: 'Only staff can create pages.' }
    }
    return { error: 'Could not create the page.' }
  }

  revalidatePath('/feed/pages')
  return { ok: true, pageId: result.page.id, slug: result.page.slug }
}

function pageWizardActionError(reason: string): string {
  switch (reason) {
    case 'email_unverified':
      return 'Verify your email before creating a page.'
    case 'draft_cap':
      return 'You already have the maximum number of page drafts.'
    case 'publish_cap':
      return 'You have reached the page publish limit for the last 7 days.'
    case 'unknown_category':
      return 'Choose a page category.'
    case 'name_required':
      return 'Enter a page name to continue.'
    case 'name_taken':
      return 'That page name is taken.'
    case 'email_required':
      return 'Enter a contact email to continue.'
    case 'invalid_email':
      return 'Enter a valid contact email.'
    case 'invalid_telephone':
      return 'Enter a valid telephone number.'
    case 'invalid_website':
      return 'Enter a valid website URL.'
    case 'invalid_whatsapp':
      return 'Enter a valid WhatsApp number or wa.me link.'
    case 'invalid_tiktok':
      return 'Enter a valid TikTok handle or URL.'
    case 'invalid_instagram':
      return 'Enter a valid Instagram handle or URL.'
    case 'not_draft':
      return 'That page is not a draft.'
    case 'not_owner':
      return 'Only the page owner can do that.'
    case 'banned':
      return 'You cannot create a page while banned.'
    case 'disabled':
      return 'Pages are turned off.'
    case 'not_allowed':
      return 'Only staff can create pages.'
    case 'not_found':
      return 'Page not found.'
    default:
      return 'Could not update the page.'
  }
}

/** Create a page draft (wizard). Verified email + pack caps required. */
export async function createPageDraftAction(
  _prev: SocialPageActionState,
  formData: FormData,
): Promise<SocialPageActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const session = await getAppSession()
  const sessionVerified = Boolean(
    (session?.user as { emailVerified?: boolean } | undefined)?.emailVerified,
  )
  // The session copy can stay false after the user row is verified.
  const emailVerified = sessionVerified || (await userEmailIsVerified(gate.userId))

  const name = String(formData.get('name') ?? '').trim()
  const description = String(formData.get('description') ?? '').trim()
  const categoryId = String(formData.get('categoryId') ?? '').trim() || null
  const avatarMediaId = String(formData.get('avatarMediaId') ?? '').trim() || null
  const coverMediaId = String(formData.get('coverMediaId') ?? '').trim() || null
  const email = String(formData.get('email') ?? '')
  const telephone = String(formData.get('telephone') ?? '')
  const website = String(formData.get('website') ?? '')
  const whatsapp = String(formData.get('whatsapp') ?? '')
  const tiktok = String(formData.get('tiktok') ?? '')
  const instagram = String(formData.get('instagram') ?? '')

  const { loadSocialModuleSettings } = await import('./settings')
  const { actorMayCreateSocialEntity } = await import('./pack-settings')
  const pack = await loadSocialModuleSettings()
  const staff = await requireAdminArea('admin.social', 'manage')
  const canCreate = actorMayCreateSocialEntity(
    pack.settings.pageWhoCanCreate,
    Boolean(staff?.user?.id),
  )

  const result = await createPageDraft(
    {
      ownerUserId: gate.userId,
      name,
      description,
      categoryId,
      avatarMediaId,
      coverMediaId,
      email,
      telephone,
      website,
      whatsapp,
      tiktok,
      instagram,
    },
    { emailVerified, canCreate },
  )
  if (!result.ok) return { error: pageWizardActionError(result.reason) }

  revalidatePath('/feed/pages')
  revalidatePath(`/feed/p/${result.page.slug}`)
  return { ok: true, pageId: result.page.id, slug: result.page.slug }
}

/** Update a draft (owner or Social staff). */
export async function updatePageDraftAction(
  _prev: SocialPageActionState,
  formData: FormData,
): Promise<SocialPageActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }

  const categoryRaw = formData.get('categoryId')
  const nameRaw = formData.get('name')
  const descriptionRaw = formData.get('description')
  const avatarRaw = formData.get('avatarMediaId')
  const coverRaw = formData.get('coverMediaId')
  const emailRaw = formData.get('email')
  const telephoneRaw = formData.get('telephone')
  const websiteRaw = formData.get('website')
  const whatsappRaw = formData.get('whatsapp')
  const tiktokRaw = formData.get('tiktok')
  const instagramRaw = formData.get('instagram')

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await updatePageDraft(
    {
      pageId,
      actorUserId: gate.userId,
      ...(categoryRaw != null
        ? { categoryId: String(categoryRaw).trim() || null }
        : {}),
      ...(nameRaw != null ? { name: String(nameRaw) } : {}),
      ...(descriptionRaw != null ? { description: String(descriptionRaw) } : {}),
      ...(avatarRaw != null
        ? { avatarMediaId: String(avatarRaw).trim() || null }
        : {}),
      ...(coverRaw != null ? { coverMediaId: String(coverRaw).trim() || null } : {}),
      ...(emailRaw != null ? { email: String(emailRaw) } : {}),
      ...(telephoneRaw != null ? { telephone: String(telephoneRaw) } : {}),
      ...(websiteRaw != null ? { website: String(websiteRaw) } : {}),
      ...(whatsappRaw != null ? { whatsapp: String(whatsappRaw) } : {}),
      ...(tiktokRaw != null ? { tiktok: String(tiktokRaw) } : {}),
      ...(instagramRaw != null ? { instagram: String(instagramRaw) } : {}),
    },
    { staffOverride },
  )
  if (!result.ok) return { error: pageWizardActionError(result.reason) }

  revalidatePath('/feed/pages')
  revalidatePath(`/feed/p/${result.page.slug}`)
  return { ok: true, pageId: result.page.id, slug: result.page.slug }
}

/** List own drafts — used by server components; thin wrapper for actions. */
export async function listOwnPageDraftsAction(): Promise<
  | { ok: true; drafts: Awaited<ReturnType<typeof listOwnPageDrafts>> }
  | { ok: false; error: string }
> {
  const gate = await requireSocialMember()
  if (!gate.ok) return { ok: false, error: gate.error }
  const drafts = await listOwnPageDrafts(gate.userId)
  return { ok: true, drafts }
}

/** Owner or Social staff delete a page (draft or active). Member path does not audit. */
export async function deleteSocialPageAction(
  _prev: SocialPageActionState,
  formData: FormData,
): Promise<SocialPageActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await deletePage(pageId, gate.userId, { staffOverride })
  if (!result.ok) return { error: pageWizardActionError(result.reason) }

  revalidatePath('/feed/pages')
  revalidatePath(`/feed/p/${result.page.id}`)
  revalidatePath(`/feed/p/${result.page.slug}`)
  return { ok: true, pageId: result.page.id, slug: result.page.slug }
}

/** Delete own draft (owner or Social staff). Media files stay. */
export async function deletePageDraftAction(
  _prev: SocialPageActionState,
  formData: FormData,
): Promise<SocialPageActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await deletePageDraft(pageId, gate.userId, { staffOverride })
  if (!result.ok) return { error: pageWizardActionError(result.reason) }

  revalidatePath('/feed/pages')
  revalidatePath(`/feed/p/${result.page.slug}`)
  return { ok: true, pageId: result.page.id, slug: result.page.slug }
}

/** Publish a draft. Cap + flip + ledger in one transaction. Idempotent when active. */
export async function publishPageAction(
  _prev: SocialPageActionState,
  formData: FormData,
): Promise<SocialPageActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await publishPage(
    { pageId, actorUserId: gate.userId },
    { staffOverride },
  )
  if (!result.ok) return { error: pageWizardActionError(result.reason) }

  revalidatePath('/feed/pages')
  revalidatePath(`/feed/p/${result.page.slug}`)
  return { ok: true, pageId: result.page.id, slug: result.page.slug }
}

function pageHandleActionError(reason: string): string {
  switch (reason) {
    case 'taken':
      return 'That handle is taken.'
    case 'reserved':
      return 'That handle is reserved.'
    case 'pending_cap':
      return 'You already have the maximum number of pending handle requests.'
    case 'change_too_soon':
      return 'You cannot change this page handle yet. Wait for the cool-down period.'
    case 'already_pending':
      return 'This page already has a pending handle request.'
    case 'no_pending':
      return 'There is no pending handle request to cancel.'
    case 'not_active':
      return 'Publish the page before claiming a handle.'
    case 'not_owner':
      return 'Only the page owner can do that.'
    case 'not_found':
      return 'Page not found.'
    case 'invalid':
      return 'Enter a valid handle.'
    default:
      return 'Could not update the handle.'
  }
}

/** Debounced availability check — own rate-limit bucket. */
export async function checkPageHandleAction(
  _prev: SocialPageHandleCheckState,
  formData: FormData,
): Promise<SocialPageHandleCheckState> {
  const gate = await requireSocialMember()
  if (!gate.ok) return { error: gate.error }

  const limited = await checkSocialHandleCheckRateLimit(gate.userId, await headers())
  if (!limited.ok) return { error: SOCIAL_HANDLE_CHECK_RATE_LIMITED_MESSAGE }

  const handle = String(formData.get('handle') ?? '')
  const pageId = String(formData.get('pageId') ?? '').trim()
  const result = await checkPageHandleAvailability(handle, {
    forPageId: pageId || undefined,
  })
  return {
    ok: true,
    availability: result.availability,
    handle: result.handle,
  }
}

/** Claim or request a page handle (page settings). No admin audit on member request. */
export async function claimPageHandleAction(
  _prev: SocialPageActionState,
  formData: FormData,
): Promise<SocialPageActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const pageId = String(formData.get('pageId') ?? '').trim()
  const handle = String(formData.get('handle') ?? '')
  if (!pageId) return { error: 'Missing page.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await claimPageHandle(
    { pageId, actorUserId: gate.userId, handle },
    { staffOverride },
  )
  if (!result.ok) {
    return {
      error: pageHandleActionError(result.reason),
      handleAvailability: result.availability ?? result.reason,
    }
  }

  if (!result.alreadyActive) {
    try {
      const session = await getAppSession()
      const email =
        typeof session?.user?.email === 'string' ? session.user.email.trim() : ''
      const { emitPageHandleRequestedEmail } = await import('./email')
      await emitPageHandleRequestedEmail({
        pageId: result.page.id,
        handle: result.handle,
        requesterUserId: gate.userId,
        status: result.mode === 'auto' ? 'active' : 'pending',
        requesterEmail: email,
      })
    } catch {
      // Soft-fail — claim already committed.
    }
  }

  revalidatePath('/feed/pages')
  revalidatePath(`/feed/p/${result.page.id}`)
  revalidatePath(`/feed/p/${result.page.slug}`)
  return {
    ok: true,
    pageId: result.page.id,
    slug: result.page.slug,
    handle: result.handle,
    mode: result.mode,
    message:
      result.mode === 'review'
        ? 'Handle request submitted for review.'
        : result.alreadyActive
          ? 'That handle is already active on this page.'
          : 'Handle claimed.',
  }
}

/** Owner cancels a pending handle request. */
export async function cancelPageHandlePendingAction(
  _prev: SocialPageActionState,
  formData: FormData,
): Promise<SocialPageActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await cancelPageHandlePending(pageId, gate.userId, {
    staffOverride,
  })
  if (!result.ok) return { error: pageHandleActionError(result.reason) }

  revalidatePath(`/feed/p/${result.page.id}`)
  revalidatePath(`/feed/p/${result.page.slug}`)
  return {
    ok: true,
    pageId: result.page.id,
    slug: result.page.slug,
    message: 'Handle request cancelled.',
  }
}

/** Owner / admin update name, description, contact, or avatar (setup checklist / settings). */
export async function updatePageSettingsAction(
  _prev: SocialPageActionState,
  formData: FormData,
): Promise<SocialPageActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }

  const nameRaw = formData.get('name')
  const descriptionRaw = formData.get('description')
  const avatarRaw = formData.get('avatarMediaId')
  const avatarFrameRaw = formData.get('avatarFrameJson')
  const emailRaw = formData.get('email')
  const telephoneRaw = formData.get('telephone')
  const websiteRaw = formData.get('website')
  const whatsappRaw = formData.get('whatsapp')
  const tiktokRaw = formData.get('tiktok')
  const instagramRaw = formData.get('instagram')

  let avatarFrame: { x: number; y: number; zoom: number } | null | undefined
  if (avatarFrameRaw != null && String(avatarFrameRaw).trim()) {
    const { normalizeImageFrame, parseImageFrameJson } = await import(
      '@/modules/media/api.server'
    )
    avatarFrame = normalizeImageFrame(parseImageFrameJson(avatarFrameRaw))
  } else if (avatarRaw != null && !String(avatarRaw).trim()) {
    avatarFrame = null
  }

  if (avatarRaw != null) {
    const avatarMediaId = String(avatarRaw).trim()
    if (avatarMediaId && !(await memberOwnsMedia(gate.userId, avatarMediaId))) {
      return { error: 'Choose a photo you uploaded.' }
    }
  }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await updatePageSettings(
    {
      pageId,
      actorUserId: gate.userId,
      ...(nameRaw != null ? { name: String(nameRaw) } : {}),
      ...(descriptionRaw != null ? { description: String(descriptionRaw) } : {}),
      ...(avatarRaw != null
        ? { avatarMediaId: String(avatarRaw).trim() || null }
        : {}),
      ...(avatarFrame !== undefined ? { avatarFrame } : {}),
      ...(emailRaw != null ? { email: String(emailRaw) } : {}),
      ...(telephoneRaw != null ? { telephone: String(telephoneRaw) } : {}),
      ...(websiteRaw != null ? { website: String(websiteRaw) } : {}),
      ...(whatsappRaw != null ? { whatsapp: String(whatsappRaw) } : {}),
      ...(tiktokRaw != null ? { tiktok: String(tiktokRaw) } : {}),
      ...(instagramRaw != null ? { instagram: String(instagramRaw) } : {}),
    },
    { staffOverride },
  )
  if (!result.ok) {
    if (result.reason === 'not_admin') {
      return { error: 'Only page admins can edit these settings.' }
    }
    return { error: pageWizardActionError(result.reason) }
  }

  revalidatePath('/feed/pages')
  revalidatePath(`/feed/p/${result.page.id}`)
  revalidatePath(`/feed/p/${result.page.slug}`)
  return { ok: true, pageId: result.page.id, slug: result.page.slug }
}

/** Page admin / Social staff set or clear the page cover (+ pan/zoom frame). */
export async function setPageCoverAction(
  _prev: SocialFeedActionState,
  formData: FormData,
): Promise<SocialFeedActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }
  const coverMediaId = String(formData.get('coverMediaId') ?? '').trim() || null
  const { normalizeImageFrame, parseImageFrameJson } = await import(
    '@/modules/media/api.server'
  )
  const coverFrame = coverMediaId
    ? parseImageFrameJson(formData.get('coverFrameJson'))
    : null
  if (coverMediaId && !(await memberOwnsMedia(gate.userId, coverMediaId))) {
    return { error: 'Choose a photo you uploaded.' }
  }

  const staff = await viewerMayModerateSocialContent(gate.userId)
  const result = await setPageCover({
    pageId,
    actorUserId: gate.userId,
    coverMediaId,
    coverFrame: coverMediaId ? normalizeImageFrame(coverFrame) : null,
    staffOverride: staff,
  })
  if (!result.ok) {
    if (result.reason === 'not_admin') return { error: 'Only page admins can edit the cover.' }
    if (result.reason === 'not_found') return { error: 'Page not found.' }
    return { error: 'Could not update the cover.' }
  }

  revalidatePath('/feed/pages')
  revalidatePath(`/feed/p/${result.page.slug}`)
  return { ok: true }
}

/** Like a page from `/feed/p/[slug]`. */
export async function likePageAction(
  _prev: SocialPageActionState,
  formData: FormData,
): Promise<SocialPageActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }

  const result = await likePage({ pageId, userId: gate.userId })
  if (!result.ok) {
    if (result.reason === 'disabled') return { error: 'Page likes are turned off.' }
    if (result.reason === 'blocked') return { error: 'You cannot like this page.' }
    if (result.reason === 'cannot_interact' || result.reason === 'banned') {
      return { error: 'You cannot like this page.' }
    }
    if (result.reason === 'not_found') return { error: 'Page not found.' }
    return { error: 'Could not like the page.' }
  }

  revalidatePath('/feed/pages')
  revalidatePath('/feed/p')
  revalidatePath('/feed')
  return { ok: true, pageId }
}

/** Unlike a page. */
export async function unlikePageAction(
  _prev: SocialPageActionState,
  formData: FormData,
): Promise<SocialPageActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }

  const result = await unlikePage(pageId, gate.userId)
  if (!result.ok) {
    if (result.reason === 'not_liked') return { error: 'You have not liked this page.' }
    return { error: 'Could not unlike the page.' }
  }

  revalidatePath('/feed/pages')
  revalidatePath('/feed/p')
  revalidatePath('/feed')
  return { ok: true, pageId }
}

/** Owner/admin: add another page admin. */
export async function addPageAdminAction(
  _prev: SocialPageActionState,
  formData: FormData,
): Promise<SocialPageActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const pageId = String(formData.get('pageId') ?? '').trim()
  const targetUserId = String(formData.get('targetUserId') ?? '').trim()
  if (!pageId || !targetUserId) return { error: 'Choose a member to make admin.' }

  const result = await addPageAdmin({
    pageId,
    actorUserId: gate.userId,
    targetUserId,
  })
  if (!result.ok) {
    if (result.reason === 'blocked') return { error: 'You cannot add this member.' }
    if (result.reason === 'cannot_interact' || result.reason === 'banned') {
      return { error: 'You cannot add this member.' }
    }
    if (result.reason === 'already_admin') return { error: 'They are already an admin.' }
    if (result.reason === 'not_admin') return { error: 'Only page admins can add admins.' }
    if (result.reason === 'self') return { error: 'You cannot add yourself.' }
    return { error: 'Could not add the admin.' }
  }

  revalidatePath('/feed/p')
  return { ok: true, pageId }
}

/** Page wall composer — page admins only. */
export async function createPageWallPostAction(
  _prev: SocialPageActionState,
  formData: FormData,
): Promise<SocialPageActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }
  if (!(await isUserPageAdmin({ userId: gate.userId, pageId }))) {
    return { error: 'Only page admins can post on the wall.' }
  }

  const rawBody = String(formData.get('body') ?? '')
  const body = sanitizeRichHtml(rawBody).trim() || rawBody.trim()

  const result = await createPageWallPostInDb({
    authorUserId: gate.userId,
    pageId,
    body,
  })
  if (!result.ok) {
    if (result.reason === 'empty_body') return { error: 'Write something before posting.' }
    if (result.reason === 'banned') return { error: 'You cannot post while banned.' }
    if (result.reason === 'blocked_word') return { error: 'That post is not allowed.' }
    if (result.reason === 'disabled_kind') {
      return { error: 'That post type is turned off in Social settings.' }
    }
    return { error: 'Could not create the post.' }
  }

  revalidateComposerPath('/feed')
  revalidateComposerPath('/feed/p')
  return { ok: true, pageId, postId: result.post.id }
}

export type SocialStoryActionState = {
  error?: string
  ok?: boolean
  storyId?: string
}

/** Create a 24h story from `/feed/stories`. Media file stays in product:media. */
export async function createStoryAction(
  _prev: SocialStoryActionState,
  formData: FormData,
): Promise<SocialStoryActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const mediaId = String(formData.get('mediaId') ?? '').trim()
  const background = String(formData.get('background') ?? '').trim()
  if (!mediaId && !background) return { error: 'Pick a photo, a video, or a background.' }
  if (mediaId && !(await memberOwnsMedia(gate.userId, mediaId))) {
    return { error: 'That media is not available.' }
  }

  const layersField = formData.get('layers')
  let layers: unknown = []
  if (layersField != null && String(layersField).trim() !== '') {
    try {
      layers = JSON.parse(String(layersField))
    } catch {
      return { error: 'Those text layers are not valid.' }
    }
  }

  const effectField = formData.get('effect')
  const effect =
    effectField == null ? undefined : String(effectField)

  const aiLabeledField = formData.get('aiLabeled')
  const aiLabeled =
    aiLabeledField == null ? undefined : String(aiLabeledField)

  const stickersField = formData.get('stickers')
  let stickers: unknown = []
  if (stickersField != null && String(stickersField).trim() !== '') {
    try {
      stickers = JSON.parse(String(stickersField))
    } catch {
      return { error: 'Those stickers are not valid.' }
    }
  }

  const tagsField = formData.get('tags')
  let tags: unknown = []
  if (tagsField != null && String(tagsField).trim() !== '') {
    try {
      tags = JSON.parse(String(tagsField))
    } catch {
      return { error: 'Those story tags are not valid.' }
    }
  }

  const musicProvider = String(formData.get('musicProvider') ?? '').trim()
  const musicTrackId = String(formData.get('musicTrackId') ?? '').trim()
  const mediaScaleField = formData.get('mediaScale')
  const mediaXField = formData.get('mediaX')
  const mediaYField = formData.get('mediaY')

  const result = await createStory({
    authorUserId: gate.userId,
    mediaId,
    background,
    layers,
    effect,
    aiLabeled,
    stickers,
    tags,
    musicProvider,
    musicTrackId,
    mediaScale: mediaScaleField == null ? undefined : String(mediaScaleField),
    mediaX: mediaXField == null ? undefined : String(mediaXField),
    mediaY: mediaYField == null ? undefined : String(mediaYField),
  })
  if (!result.ok) {
    if (result.reason === 'banned') return { error: 'You cannot post a story while banned.' }
    if (result.reason === 'unknown_media') return { error: 'That media is not available.' }
    if (result.reason === 'invalid_media') {
      return { error: 'Stories need one image or one video.' }
    }
    if (result.reason === 'invalid_media_frame') {
      return { error: 'That story frame is not valid.' }
    }
    if (result.reason === 'invalid_layer') {
      return { error: 'Those text layers are not valid.' }
    }
    if (result.reason === 'invalid_effect') {
      return { error: 'That story effect is not valid.' }
    }
    if (result.reason === 'invalid_background') {
      return { error: 'That story background is not valid.' }
    }
    if (result.reason === 'invalid_sticker') {
      return { error: 'Those stickers are not valid.' }
    }
    if (result.reason === 'unknown_sticker') {
      return { error: 'That sticker is not available.' }
    }
    if (result.reason === 'unknown_music') {
      return { error: 'That track is not available.' }
    }
    if (result.reason === 'disabled') {
      return { error: 'Mentions are turned off.' }
    }
    if (result.reason === 'cannot_interact') {
      return { error: 'You cannot tag that member.' }
    }
    return { error: 'Could not create the story.' }
  }

  revalidateComposerPath('/feed/stories')
  revalidateComposerPath('/feed')
  return { ok: true, storyId: result.story.id }
}

export type StoryStickerCatalogItem = {
  id: string
  alt: string
}

/**
 * Public Lottie stickers (Media purpose sticker). Empty when none are uploaded.
 */
export async function listStoryStickersAction(): Promise<StoryStickerCatalogItem[]> {
  const gate = await requireSocialMember()
  if (!gate.ok) return []
  try {
    return await listPublicStickerAssets()
  } catch {
    return []
  }
}

export type StoryMentionSearchHit = {
  userId: string
  handle: string
  displayName: string
}

/**
 * Story tag picker. Calls Profiles `searchPublicPersonas` (handle / display name
 * only — no email). Omits the author and anyone who fails canInteract.
 */
export async function searchStoryMentionAction(
  q: string,
): Promise<StoryMentionSearchHit[]> {
  const gate = await requireSocialMember()
  if (!gate.ok) return []
  const query = String(q ?? '').trim()
  if (query.length < 2) return []

  const hits = await searchPublicPersonas({ q: query, limit: 16 })
  const out: StoryMentionSearchHit[] = []
  for (const hit of hits) {
    const userId = hit.userId.trim()
    if (!userId || userId === gate.userId) continue
    const [blocked, actorHidden, otherHidden, actorBannedAt, otherBannedAt] =
      await Promise.all([
        areBlocked(gate.userId, userId),
        isMemberAccountHidden(gate.userId),
        isMemberAccountHidden(userId),
        getMemberBannedAt(gate.userId),
        getMemberBannedAt(userId),
      ])
    if (
      !canInteract(gate.userId, userId, {
        isBlocked: blocked,
        actorHidden,
        otherHidden,
        actorBannedAt,
        otherBannedAt,
      })
    ) {
      continue
    }
    out.push({
      userId,
      handle: hit.handle,
      displayName: hit.displayName,
    })
    if (out.length >= 8) break
  }
  return out
}

export type StoryMusicSearchHit = {
  provider: MusicProviderId
  trackId: string
  title: string
  artist: string
}

/**
 * Story music search. Calls MusicCatalogPort. Vendor keys stay on the server.
 * Hits are title and id only — the preview URL is not included.
 */
export async function searchStoryMusicAction(q: string): Promise<StoryMusicSearchHit[]> {
  const gate = await requireSocialMember()
  if (!gate.ok) return []
  const query = String(q ?? '').trim()
  if (query.length < 2) return []

  const catalogs = getMusicCatalog()
  const hits: StoryMusicSearchHit[] = []
  const seen = new Set<string>()
  for (const catalog of catalogs) {
    try {
      const result = await catalog.search({ q: query, limit: 8, userId: gate.userId })
      if (!result.ok) continue
      for (const track of result.tracks) {
        const key = `${track.provider}\0${track.trackId}`
        if (seen.has(key)) continue
        seen.add(key)
        hits.push({
          provider: track.provider,
          trackId: track.trackId,
          title: track.title,
          artist: track.artist,
        })
        if (hits.length >= 8) return hits
      }
    } catch {
      console.error('story music search failed')
    }
  }
  return hits
}

export type StoryMusicPreviewState =
  | { ok: true; url: string; kind: MusicPreviewKind; provider: MusicProviderId }
  | { ok: false }

/**
 * Fresh catalog preview for the dock or the viewer. The URL is not stored.
 */
export async function previewStoryMusicAction(
  providerId: string,
  trackId: string,
): Promise<StoryMusicPreviewState> {
  const gate = await requireSocialMember()
  if (!gate.ok) return { ok: false }
  const provider = getReadyMusicProvider(String(providerId ?? '').trim())
  if (!provider) return { ok: false }
  try {
    const result = await provider.preview(String(trackId ?? '').trim(), gate.userId)
    if (!result.ok) return { ok: false }
    return {
      ok: true,
      url: result.preview.url,
      kind: result.preview.kind,
      provider: result.preview.provider,
    }
  } catch {
    console.error('story music preview failed')
    return { ok: false }
  }
}

/** Author or Social staff (admin / dev) deletes a story. Media file stays. */
export async function deleteStoryAction(
  _prev: SocialStoryActionState,
  formData: FormData,
): Promise<SocialStoryActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const storyId = String(formData.get('storyId') ?? '').trim()
  if (!storyId) return { error: 'Choose a story.' }

  const canManagePosts = await viewerMayModerateSocialContent(gate.userId)
  const result = await deleteStory(
    { actorUserId: gate.userId, storyId },
    { canManagePosts },
  )
  if (!result.ok) {
    if (result.reason === 'not_author') return { error: 'You can only delete your own stories.' }
    if (result.reason === 'not_found') return { error: 'That story is no longer there.' }
    return { error: 'Could not delete the story.' }
  }

  revalidateComposerPath('/feed/stories')
  revalidateComposerPath('/feed')
  return { ok: true, storyId }
}

/** Mark a story seen. Calls canInteract with the author. */
export async function recordStoryViewAction(
  _prev: SocialStoryActionState,
  formData: FormData,
): Promise<SocialStoryActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const storyId = String(formData.get('storyId') ?? '').trim()
  if (!storyId) return { error: 'Missing story.' }

  const result = await recordStoryView({
    storyId,
    userId: gate.userId,
  })
  if (!result.ok) {
    if (result.reason === 'expired') return { error: 'That story has expired.' }
    if (result.reason === 'blocked' || result.reason === 'cannot_interact') {
      return { error: 'You cannot view this story.' }
    }
    if (result.reason === 'not_found') return { error: 'Story not found.' }
    return { error: 'Could not mark the story seen.' }
  }

  revalidatePath('/feed/stories')
  return { ok: true, storyId }
}

export type SocialAlbumActionState = {
  error?: string
  ok?: boolean
  albumId?: string
  itemId?: string
}

function revalidateAlbumOwnerPaths(ownerType: string, ownerId: string) {
  if (ownerType === 'user') {
    revalidatePath('/feed')
    return
  }
  if (ownerType === 'group') {
    revalidatePath('/feed/groups')
    revalidatePath('/feed/g')
    return
  }
  if (ownerType === 'page') {
    revalidatePath('/feed/pages')
    revalidatePath('/feed/p')
  }
}

/** Create a named album on a member, group, or page. Files stay in Media. */
export async function createAlbumAction(
  _prev: SocialAlbumActionState,
  formData: FormData,
): Promise<SocialAlbumActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const title = String(formData.get('title') ?? '').trim()
  const ownerTypeRaw = String(formData.get('ownerType') ?? '').trim()
  const ownerId = String(formData.get('ownerId') ?? '').trim()
  const coverMediaId = String(formData.get('coverMediaId') ?? '').trim() || null
  if (!title || !ownerId) return { error: 'Name the album.' }
  if (!isAlbumOwnerType(ownerTypeRaw)) return { error: 'Choose where this album lives.' }

  let isGroupMember = false
  let isPageAdmin = false
  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  if (ownerTypeRaw === 'group') {
    isGroupMember = await isUserActiveGroupMember({
      userId: gate.userId,
      groupId: ownerId,
    })
    if (!isGroupMember && !staffOverride) return { error: 'Join the group to create an album.' }
  } else if (ownerTypeRaw === 'page') {
    isPageAdmin = await isUserPageAdmin({
      userId: gate.userId,
      pageId: ownerId,
    })
    if (!isPageAdmin) return { error: 'Only page admins can create albums.' }
  } else if (ownerId !== gate.userId) {
    return { error: 'You can only create albums on your own profile.' }
  }

  if (coverMediaId && !(await memberOwnsMedia(gate.userId, coverMediaId))) {
    return { error: 'That media is not available.' }
  }

  const result = await createAlbum({
    title,
    ownerType: ownerTypeRaw,
    ownerId,
    createdByUserId: gate.userId,
    coverMediaId,
    isGroupMember,
    isPageAdmin,
    staffOverride,
  })
  if (!result.ok) {
    if (result.reason === 'banned') return { error: 'You cannot create albums while banned.' }
    if (result.reason === 'unknown_media') return { error: 'That media is not available.' }
    if (result.reason === 'not_allowed') return { error: 'You cannot create this album.' }
    return { error: 'Could not create the album.' }
  }

  revalidateAlbumOwnerPaths(result.album.ownerType, result.album.ownerId)
  return { ok: true, albumId: result.album.id }
}

/** Add a Media file to an album. Unknown mediaId is refused. */
export async function addAlbumItemAction(
  _prev: SocialAlbumActionState,
  formData: FormData,
): Promise<SocialAlbumActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const albumId = String(formData.get('albumId') ?? '').trim()
  const mediaId = String(formData.get('mediaId') ?? '').trim()
  if (!albumId) return { error: 'Choose an album.' }
  if (!mediaId) return { error: 'Pick a photo or video.' }
  if (!(await memberOwnsMedia(gate.userId, mediaId))) {
    return { error: 'That media is not available.' }
  }

  const album = await findAlbum(albumId)
  if (!album) return { error: 'Album not found.' }

  let isGroupMember = false
  let isPageAdmin = false
  if (album.ownerType === 'group') {
    isGroupMember = await isUserActiveGroupMember({
      userId: gate.userId,
      groupId: album.ownerId,
    })
  } else if (album.ownerType === 'page') {
    isPageAdmin = await isUserPageAdmin({
      userId: gate.userId,
      pageId: album.ownerId,
    })
  }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await addAlbumItem({
    albumId,
    mediaId,
    actorUserId: gate.userId,
    isGroupMember,
    isPageAdmin,
    staffOverride,
  })
  if (!result.ok) {
    if (result.reason === 'banned') return { error: 'You cannot add to albums while banned.' }
    if (result.reason === 'unknown_media') return { error: 'That media is not available.' }
    if (result.reason === 'not_allowed') return { error: 'You cannot add to this album.' }
    if (result.reason === 'not_found') return { error: 'Album not found.' }
    return { error: 'Could not add that file.' }
  }

  revalidateAlbumOwnerPaths(album.ownerType, album.ownerId)
  return { ok: true, albumId, itemId: result.item.id }
}

/** Remove one Media bind from an album. The file stays in Media. */
export async function removeAlbumItemAction(
  _prev: SocialAlbumActionState,
  formData: FormData,
): Promise<SocialAlbumActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const albumId = String(formData.get('albumId') ?? '').trim()
  const mediaId = String(formData.get('mediaId') ?? '').trim()
  if (!albumId) return { error: 'Choose an album.' }
  if (!mediaId) return { error: 'Choose a file.' }

  const album = await findAlbum(albumId)
  if (!album) return { error: 'Album not found.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await removeAlbumItem({
    albumId,
    mediaId,
    actorUserId: gate.userId,
    staffOverride,
  })
  if (!result.ok) {
    if (result.reason === 'not_allowed') return { error: 'You cannot change this album.' }
    if (result.reason === 'not_found') return { error: 'That file is not in this album.' }
    return { error: 'Could not remove that file.' }
  }

  revalidateAlbumOwnerPaths(album.ownerType, album.ownerId)
  return { ok: true, albumId, itemId: result.item.id }
}

/** Delete an album and its item binds. Media files stay. */
export async function deleteAlbumAction(
  _prev: SocialAlbumActionState,
  formData: FormData,
): Promise<SocialAlbumActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const albumId = String(formData.get('albumId') ?? '').trim()
  if (!albumId) return { error: 'Choose an album.' }

  const album = await findAlbum(albumId)
  if (!album) return { error: 'Album not found.' }

  const staffOverride = await viewerMayModerateSocialContent(gate.userId)
  const result = await deleteAlbum({
    albumId,
    actorUserId: gate.userId,
    staffOverride,
  })
  if (!result.ok) {
    if (result.reason === 'not_allowed') return { error: 'You cannot delete this album.' }
    if (result.reason === 'not_found') return { error: 'Album not found.' }
    return { error: 'Could not delete the album.' }
  }

  revalidateAlbumOwnerPaths(album.ownerType, album.ownerId)
  return { ok: true, albumId }
}

export type SocialPeopleActionState = {
  error?: string
  ok?: boolean
}

/** Member write: signed-in Social member, then the shared write limiter. Staff are not exempt. */
async function requireSocialMemberWrite(): Promise<
  { ok: true; userId: string } | { ok: false; error: string }
> {
  const gate = await requireSocialMember()
  if (!gate.ok) return gate
  const rateLimited = await socialWriteRateLimited(gate.userId)
  if (rateLimited) return { ok: false, error: rateLimited }
  return gate
}

async function requireSocialMember(): Promise<
  { ok: true; userId: string } | { ok: false; error: string }
> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { ok: false, error: 'Social is disabled.' }
  }
  const session = await getAppSession()
  const userId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!userId) return { ok: false, error: 'Sign in to continue.' }
  return { ok: true, userId }
}

/** After member gate; before create / mail writes. Staff are not exempt. */
async function socialWriteRateLimited(userId: string): Promise<string | null> {
  const limited = await checkSocialWriteRateLimit(userId, await headers())
  if (!limited.ok) return SOCIAL_WRITE_RATE_LIMITED_MESSAGE
  return null
}

export type SocialCommentActionState = {
  error?: string
  ok?: boolean
  /** Set on a successful create / edit so the client can refresh once per write. */
  commentId?: string
}

/** Social staff, or host event/page moderator for a conversation thread. */
async function viewerMayModerateComment(
  userId: string,
  commentId: string,
): Promise<boolean> {
  if (await viewerMayModerateSocialContent(userId)) return true
  const { findComment } = await import('./comments-store')
  const comment = await findComment(commentId)
  if (!comment) return false
  const { findConversationByPostId } = await import('./host-conversation-store')
  const conversation = await findConversationByPostId(comment.postId)
  if (!conversation) return false
  const { resolveHostConversationCanModerate } = await import('./host-resolve')
  return resolveHostConversationCanModerate(conversation, userId)
}

async function viewerIsGroupModeratorForComment(
  userId: string,
  commentId: string,
): Promise<boolean> {
  const { findComment } = await import('./comments-store')
  const comment = await findComment(commentId)
  if (!comment) return false
  const { findPost } = await import('./posts-store')
  const post = await findPost(comment.postId)
  if (!post?.groupId) return false
  return isUserGroupModerator(userId, post.groupId)
}

async function revalidateHostConversationPath(postId: string): Promise<void> {
  try {
    const { findConversationByPostId } = await import('./host-conversation-store')
    const conversation = await findConversationByPostId(postId)
    const path = conversation?.hostPath?.trim()
    if (path) revalidatePath(path)
  } catch {
    /* host path optional */
  }
}

/** Comment on a post, or reply to any comment in the thread. */
export async function createCommentAction(
  _prev: SocialCommentActionState,
  formData: FormData,
): Promise<SocialCommentActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const postId = String(formData.get('postId') ?? '').trim()
  const parentCommentId = String(formData.get('parentCommentId') ?? '').trim() || null
  const body = String(formData.get('body') ?? '').trim()
  if (!postId) return { error: 'Choose a post.' }
  if (!body) return { error: 'Write a comment first.' }

  const { createComment } = await import('./comments-store')
  const result = await createComment({
    authorUserId: gate.userId,
    postId,
    parentCommentId,
    body,
  })
  if (!result.ok) {
    if (result.reason === 'empty_body') return { error: 'Write a comment first.' }
    if (result.reason === 'parent_not_found') return { error: 'That comment is no longer there.' }
    if (result.reason === 'cannot_view') return { error: 'You cannot comment on this post.' }
    if (result.reason === 'cannot_interact') return { error: 'You cannot comment on this post.' }
    if (result.reason === 'disabled') return { error: 'Comments are turned off.' }
    if (result.reason === 'too_long') return { error: 'That comment is too long.' }
    if (result.reason === 'blocked_word') return { error: 'That comment is not allowed.' }
    if (result.reason === 'held') return { error: 'Comments wait until this post is approved.' }
    return { error: 'Could not post the comment.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  await revalidateHostConversationPath(postId)
  return { ok: true, commentId: result.comment.id }
}

/** Edit a comment. Author, or Social staff with admin.social edit. */
export async function editCommentAction(
  _prev: SocialCommentActionState,
  formData: FormData,
): Promise<SocialCommentActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const commentId = String(formData.get('commentId') ?? '').trim()
  const body = String(formData.get('body') ?? '').trim()
  if (!commentId) return { error: 'Choose a comment.' }
  if (!body) return { error: 'Write a comment first.' }

  const canManagePosts = await viewerMayModerateComment(gate.userId, commentId)
  const { editComment } = await import('./comments-store')
  const result = await editComment(
    { actorUserId: gate.userId, commentId, body },
    { canManagePosts },
  )
  if (!result.ok) {
    if (result.reason === 'empty_body') return { error: 'Write a comment first.' }
    if (result.reason === 'not_author') return { error: 'You can only edit your own comments.' }
    if (result.reason === 'not_found') return { error: 'That comment is no longer there.' }
    if (result.reason === 'banned') return { error: 'You cannot comment while banned.' }
    if (result.reason === 'too_long') return { error: 'That comment is too long.' }
    if (result.reason === 'blocked_word') return { error: 'That comment is not allowed.' }
    return { error: 'Could not save the comment.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  const { findComment } = await import('./comments-store')
  const edited = await findComment(commentId)
  if (edited) await revalidateHostConversationPath(edited.postId)
  return { ok: true, commentId }
}

/** Delete a comment. Author, or Social staff with admin.social edit. */
export async function deleteCommentAction(
  _prev: SocialCommentActionState,
  formData: FormData,
): Promise<SocialCommentActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const commentId = String(formData.get('commentId') ?? '').trim()
  if (!commentId) return { error: 'Choose a comment.' }

  const canManagePosts = await viewerMayModerateComment(gate.userId, commentId)
  const isGroupModerator = await viewerIsGroupModeratorForComment(
    gate.userId,
    commentId,
  )
  const { deleteComment, findComment } = await import('./comments-store')
  const existing = await findComment(commentId)
  const result = await deleteComment(
    { actorUserId: gate.userId, commentId },
    { canManagePosts, isGroupModerator },
  )
  if (!result.ok) {
    if (result.reason === 'not_author') return { error: 'You cannot delete that comment.' }
    if (result.reason === 'not_found') return { error: 'That comment is no longer there.' }
    return { error: 'Could not delete the comment.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  if (existing) await revalidateHostConversationPath(existing.postId)
  return { ok: true, commentId }
}

/** Group moderator or Social staff: hide another member’s comment. */
export async function hideGroupCommentAction(
  _prev: SocialCommentActionState,
  formData: FormData,
): Promise<SocialCommentActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }
  const commentId = String(formData.get('commentId') ?? '').trim()
  if (!commentId) return { error: 'Choose a comment.' }
  const canManagePosts = await viewerMayModerateSocialContent(gate.userId)
  const isGroupModerator = await viewerIsGroupModeratorForComment(
    gate.userId,
    commentId,
  )
  const { hideGroupComment, findComment } = await import('./comments-store')
  const result = await hideGroupComment(
    { actorUserId: gate.userId, commentId },
    { isGroupModerator, canManagePosts },
  )
  if (!result.ok) {
    if (result.reason === 'cannot_manage') {
      return { error: 'Only group moderators can hide this comment.' }
    }
    return { error: 'Could not hide the comment.' }
  }
  revalidatePath('/feed')
  revalidatePath('/feed/g')
  const hidden = await findComment(commentId)
  if (hidden) await revalidateHostConversationPath(hidden.postId)
  return { ok: true, commentId }
}

/** Set the viewer's reaction on a post, a comment, or a story. One row per person per target. */
export async function setReactionAction(
  _prev: SocialCommentActionState,
  formData: FormData,
): Promise<SocialCommentActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const targetType = String(formData.get('targetType') ?? '').trim()
  const targetId = String(formData.get('targetId') ?? '').trim()
  const kind = String(formData.get('kind') ?? '').trim()
  const remove = String(formData.get('remove') ?? '').trim() === '1'
  if (
    !targetId ||
    (targetType !== 'post' && targetType !== 'comment' && targetType !== 'story')
  ) {
    return { error: 'Choose a post, a comment, or a story.' }
  }

  if (remove) {
    const { clearReaction } = await import('./reactions-store')
    const cleared = await clearReaction({
      actorUserId: gate.userId,
      targetType,
      targetId,
    })
    if (!cleared.ok) {
      if (cleared.reason === 'cannot_view' || cleared.reason === 'cannot_interact') {
        return { error: 'You cannot react to that.' }
      }
      return { error: 'Could not save the reaction.' }
    }
    revalidatePath('/feed')
    revalidatePath('/feed/post')
    revalidatePath('/feed/stories')
    if (targetType === 'post') await revalidateHostConversationPath(targetId)
    else if (targetType === 'comment') {
      const { findComment } = await import('./comments-store')
      const comment = await findComment(targetId)
      if (comment) await revalidateHostConversationPath(comment.postId)
    }
    return { ok: true, commentId: `${targetType}:${targetId}:clear` }
  }

  const { likeComment, likePost, likeStory } = await import('./reactions-store')
  const result =
    targetType === 'comment'
      ? await likeComment({ actorUserId: gate.userId, commentId: targetId, kind })
      : targetType === 'story'
        ? await likeStory({ actorUserId: gate.userId, storyId: targetId, kind })
        : await likePost({ actorUserId: gate.userId, postId: targetId, kind })
  if (!result.ok) {
    if (result.reason === 'disabled_kind') return { error: 'That reaction is turned off.' }
    if (result.reason === 'invalid_kind') return { error: 'Choose a reaction.' }
    if (result.reason === 'cannot_view' || result.reason === 'cannot_interact') {
      return { error: 'You cannot react to that.' }
    }
    return { error: 'Could not save the reaction.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  revalidatePath('/feed/stories')
  if (targetType === 'post') await revalidateHostConversationPath(targetId)
  else if (targetType === 'comment') {
    const { findComment } = await import('./comments-store')
    const comment = await findComment(targetId)
    if (comment) await revalidateHostConversationPath(comment.postId)
  }
  return { ok: true, commentId: `${targetType}:${targetId}:${result.reaction.kind}` }
}

export type SocialStoryReplyActionState = {
  error?: string
  ok?: boolean
  storyId?: string
}

/** Send a story reply through Chat. Does not store a Social comment. */
export async function replyToStoryAction(
  _prev: SocialStoryReplyActionState,
  formData: FormData,
): Promise<SocialStoryReplyActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const storyId = String(formData.get('storyId') ?? '').trim()
  const body = String(formData.get('storyReply') ?? '')
  if (!storyId) return { error: 'That story is not available.' }

  const { replyToStory } = await import('./story-reply-store')
  const result = await replyToStory({
    actorUserId: gate.userId,
    storyId,
    body,
  })
  if (!result.ok) {
    if (result.reason === 'empty') return { error: 'Write a reply.' }
    if (result.reason === 'self') return { error: 'You cannot reply to your own story.' }
    if (result.reason === 'chat_off') return { error: 'Chat is off.' }
    if (
      result.reason === 'cannot_view' ||
      result.reason === 'cannot_interact' ||
      result.reason === 'refused'
    ) {
      return { error: 'You cannot reply to that story.' }
    }
    return { error: 'Could not send the reply.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/stories')
  revalidatePath('/messages')
  return { ok: true, storyId }
}

/** Send a friend request from /feed/people. Mail failure does not roll back. */
export async function requestFriendAction(
  _prev: SocialPeopleActionState,
  formData: FormData,
): Promise<SocialPeopleActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const otherId = String(formData.get('userId') ?? '').trim()
  if (!otherId) return { error: 'Choose a member.' }

  const result = await requestFriendshipNotifying(gate.userId, otherId)
  if (!result.ok) {
    if (result.reason === 'blocked') return { error: 'You cannot request this member.' }
    if (result.reason === 'banned') return { error: 'You cannot request this member.' }
    if (result.reason === 'already_friends') return { error: 'You are already friends.' }
    if (result.reason === 'self') return { error: 'You cannot request yourself.' }
    if (result.reason === 'disabled') return { error: 'Friend requests are turned off.' }
    if (result.reason === 'pending_cap') {
      return { error: 'You already have the maximum number of pending friend requests.' }
    }
    return { error: 'Could not send the request.' }
  }

  revalidatePath('/feed/people')
  revalidatePath('/feed/requests')
  return { ok: true }
}

/** Accept an incoming friend request. */
export async function acceptFriendAction(
  _prev: SocialPeopleActionState,
  formData: FormData,
): Promise<SocialPeopleActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const otherId = String(formData.get('userId') ?? '').trim()
  if (!otherId) return { error: 'Choose a member.' }

  const result = await acceptFriendship(gate.userId, otherId)
  if (!result.ok) {
    if (result.reason === 'blocked') return { error: 'You cannot accept this request.' }
    return { error: 'Could not accept the request.' }
  }

  revalidatePath('/feed/people')
  revalidatePath('/feed/requests')
  revalidatePath('/feed')
  return { ok: true }
}

/** Decline an incoming friend request. */
export async function declineFriendAction(
  _prev: SocialPeopleActionState,
  formData: FormData,
): Promise<SocialPeopleActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const otherId = String(formData.get('userId') ?? '').trim()
  if (!otherId) return { error: 'Choose a member.' }

  const result = await declineFriendship(gate.userId, otherId)
  if (!result.ok) {
    if (result.reason === 'blocked') return { error: 'You cannot decline this request.' }
    return { error: 'Could not decline the request.' }
  }

  revalidatePath('/feed/people')
  revalidatePath('/feed/requests')
  return { ok: true }
}

/** Cancel an outgoing friend request. */
export async function cancelFriendAction(
  _prev: SocialPeopleActionState,
  formData: FormData,
): Promise<SocialPeopleActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const otherId = String(formData.get('userId') ?? '').trim()
  if (!otherId) return { error: 'Choose a member.' }

  const result = await cancelFriendship(gate.userId, otherId)
  if (!result.ok) {
    if (result.reason === 'blocked') return { error: 'You cannot cancel this request.' }
    if (result.reason === 'not_requester') return { error: 'You cannot cancel this request.' }
    return { error: 'Could not cancel the request.' }
  }

  revalidatePath('/feed/people')
  revalidatePath('/feed/requests')
  revalidatePath('/feed')
  return { ok: true }
}

/** Unfriend an accepted pair. A blocked pair stays refused. */
export async function unfriendAction(
  _prev: SocialPeopleActionState,
  formData: FormData,
): Promise<SocialPeopleActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const otherId = String(formData.get('userId') ?? '').trim()
  if (!otherId) return { error: 'Choose a member.' }

  const result = await unfriend(gate.userId, otherId)
  if (!result.ok) {
    if (result.reason === 'blocked') return { error: 'You cannot unfriend this member.' }
    if (result.reason === 'not_friends') return { error: 'You are not friends with this member.' }
    return { error: 'Could not unfriend this member.' }
  }

  revalidatePath('/feed/people')
  revalidatePath('/feed')
  return { ok: true }
}

/** Clear only this member’s own block. Banned members may still unblock. */
export async function unblockUserAction(
  _prev: SocialPeopleActionState,
  formData: FormData,
): Promise<SocialPeopleActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const otherId = String(formData.get('userId') ?? '').trim()
  if (!otherId) return { error: 'Choose a member.' }
  if (otherId === gate.userId) return { error: 'You cannot unblock yourself.' }

  const result = await unblockUser(gate.userId, otherId)
  if (!result.ok) {
    if (result.reason === 'not_blocker') return { error: 'You cannot unblock this member.' }
    return { error: 'Could not unblock this member.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/people')
  revalidatePath('/feed/following')
  revalidatePath('/feed/post')
  revalidatePath('/feed/u')
  return { ok: true }
}

/** Block a member from a post/comment ··· menu. */
export async function blockUserAction(
  _prev: SocialPeopleActionState,
  formData: FormData,
): Promise<SocialPeopleActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const otherId = String(formData.get('userId') ?? '').trim()
  if (!otherId) return { error: 'Choose a member.' }
  if (otherId === gate.userId) return { error: 'You cannot block yourself.' }

  const result = await blockUser(gate.userId, otherId)
  if (!result.ok) {
    if (result.reason === 'self') return { error: 'You cannot block yourself.' }
    return { error: 'Could not block this member.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/people')
  revalidatePath('/feed/following')
  revalidatePath('/feed/post')
  revalidatePath('/feed/u')
  return { ok: true }
}

export type SocialQuietActionState = {
  error?: string
  ok?: boolean
}

/** Hide a post for this viewer only. Idempotent; feed SQL excludes before LIMIT. */
export async function hidePostAction(
  _prev: SocialQuietActionState,
  formData: FormData,
): Promise<SocialQuietActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Missing post.' }

  const result = await hidePost({ userId: gate.userId, postId })
  if (!result.ok) {
    if (result.reason === 'cannot_view') return { error: 'You cannot hide this post.' }
    if (result.reason === 'banned') return { error: 'Your Social account is restricted.' }
    return { error: 'Could not hide this post.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/following')
  revalidatePath('/feed/discover')
  return { ok: true }
}

/** Undo a viewer hide (small feed undo). */
export async function unhidePostAction(
  _prev: SocialQuietActionState,
  formData: FormData,
): Promise<SocialQuietActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Missing post.' }

  const result = await unhidePost(gate.userId, postId)
  if (!result.ok) {
    if (result.reason === 'not_hidden') return { error: 'That post is not hidden.' }
    return { error: 'Could not undo hide.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/following')
  revalidatePath('/feed/discover')
  return { ok: true }
}

/** Mute a person — their posts drop from this viewer’s home / following / discover. */
export async function muteUserAction(
  _prev: SocialQuietActionState,
  formData: FormData,
): Promise<SocialQuietActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const otherId = String(formData.get('userId') ?? '').trim()
  if (!otherId) return { error: 'Choose a member.' }
  if (otherId === gate.userId) return { error: 'You cannot mute yourself.' }

  const result = await muteUser({
    muterUserId: gate.userId,
    mutedUserId: otherId,
  })
  if (!result.ok) {
    if (result.reason === 'self') return { error: 'You cannot mute yourself.' }
    if (result.reason === 'banned') return { error: 'Your Social account is restricted.' }
    return { error: 'Could not mute this member.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/following')
  revalidatePath('/feed/discover')
  revalidatePath('/feed/people')
  revalidatePath('/feed/u')
  return { ok: true }
}

/** Unmute a person — their posts return to this viewer’s feeds. */
export async function unmuteUserAction(
  _prev: SocialQuietActionState,
  formData: FormData,
): Promise<SocialQuietActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const otherId = String(formData.get('userId') ?? '').trim()
  if (!otherId) return { error: 'Choose a member.' }

  const result = await unmuteUser(gate.userId, otherId)
  if (!result.ok) {
    if (result.reason === 'not_muted') return { error: 'That member is not muted.' }
    return { error: 'Could not unmute this member.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/following')
  revalidatePath('/feed/discover')
  revalidatePath('/feed/people')
  revalidatePath('/feed/u')
  return { ok: true }
}

export type SocialStoryReportActionState = {
  error?: string
  ok?: boolean
}

/** File a story report (abuse reason, or other + a note). */
export async function reportStoryAction(
  _prev: SocialStoryReportActionState,
  formData: FormData,
): Promise<SocialStoryReportActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const storyId = String(formData.get('storyId') ?? '').trim()
  const reason = String(formData.get('reason') ?? '').trim()
  const note = String(formData.get('note') ?? '')
  if (!storyId) return { error: 'That story is not available.' }

  const result = await createStoryReport({
    reporterUserId: gate.userId,
    storyId,
    reason,
    note,
  })
  if (!result.ok) {
    if (result.reason === 'no_story') return { error: 'That story is not available.' }
    if (result.reason === 'cannot_view') return { error: 'You cannot report this story.' }
    if (result.reason === 'self') return { error: 'You cannot report your own story.' }
    if (result.reason === 'invalid_reason') return { error: 'That report reason is off.' }
    if (result.reason === 'invalid') return { error: 'Describe what is not working.' }
    return { error: 'Could not report this story.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/stories')
  revalidatePath('/admin/social')
  return { ok: true }
}

export type SocialMemberReportActionState = {
  error?: string
  ok?: boolean
}

/** File a member report from the profile header. A second flag updates the open row. */
export async function reportMemberAction(
  _prev: SocialMemberReportActionState,
  formData: FormData,
): Promise<SocialMemberReportActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const targetUserId = String(formData.get('userId') ?? '').trim()
  const reason = String(formData.get('reason') ?? '').trim()
  const note = String(formData.get('note') ?? '')
  if (!targetUserId) return { error: 'Choose a member.' }

  const result = await createMemberReport({
    reporterUserId: gate.userId,
    targetUserId,
    reason,
    note,
  })
  if (!result.ok) {
    if (result.reason === 'no_member') return { error: 'That member is not available.' }
    if (result.reason === 'self') return { error: 'You cannot report yourself.' }
    if (result.reason === 'invalid_reason') return { error: 'That report reason is off.' }
    return { error: 'Could not report this member.' }
  }

  revalidatePath('/feed/u')
  revalidatePath('/admin/social')
  refreshCurrentRoute()
  return { ok: true }
}

export type SocialPostReportActionState = {
  error?: string
  ok?: boolean
}

function reportRefuseError(
  reason: string,
  target: 'post' | 'comment',
): string {
  if (reason === 'no_post') return 'That post is not available.'
  if (reason === 'cannot_view') {
    return target === 'comment'
      ? 'You cannot report this comment.'
      : 'You cannot report this post.'
  }
  if (reason === 'comment_not_found') return 'That comment is not available.'
  if (reason === 'invalid_reason') return 'That report reason is off.'
  return target === 'comment'
    ? 'Could not report this comment.'
    : 'Could not report this post.'
}

/** File a post report. A second flag updates the open row. */
export async function reportPostAction(
  _prev: SocialPostReportActionState,
  formData: FormData,
): Promise<SocialPostReportActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const postId = String(formData.get('postId') ?? '').trim()
  const reason = String(formData.get('reason') ?? '').trim()
  const note = String(formData.get('note') ?? '')
  if (!postId) return { error: 'That post is not available.' }

  const result = await createReport({
    reporterUserId: gate.userId,
    postId,
    reason,
    note,
  })
  if (!result.ok) return { error: reportRefuseError(result.reason, 'post') }

  revalidatePath('/feed')
  revalidatePath('/admin/social')
  refreshCurrentRoute()
  return { ok: true }
}

/** File a comment report on a visible post. A second flag updates the open row. */
export async function reportCommentAction(
  _prev: SocialPostReportActionState,
  formData: FormData,
): Promise<SocialPostReportActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const postId = String(formData.get('postId') ?? '').trim()
  const commentId = String(formData.get('commentId') ?? '').trim()
  const reason = String(formData.get('reason') ?? '').trim()
  const note = String(formData.get('note') ?? '')
  if (!postId) return { error: 'That post is not available.' }
  if (!commentId) return { error: 'That comment is not available.' }

  const result = await createReport({
    reporterUserId: gate.userId,
    postId,
    commentId,
    reason,
    note,
  })
  if (!result.ok) return { error: reportRefuseError(result.reason, 'comment') }

  revalidatePath('/feed')
  revalidatePath('/admin/social')
  refreshCurrentRoute()
  return { ok: true }
}

export type SocialModerationActionState = {
  error?: string
  ok?: boolean
}

/** Review queue: dismiss or hide an open report. */
export async function resolveSocialReportAction(
  _prev: SocialModerationActionState,
  formData: FormData,
): Promise<SocialModerationActionState> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const reportId = String(formData.get('reportId') ?? '').trim()
  const status = String(formData.get('status') ?? '').trim()
  if (!reportId) return { error: 'Missing report.' }
  if (status !== 'hidden' && status !== 'dismissed') {
    return { error: 'Choose Hide, Remove, Ban, or Dismiss.' }
  }

  const result = await resolveReport(
    { actorUserId, reportId, status },
    { canManageReports: true, canManagePosts: true },
  )
  if (!result.ok) {
    if (result.reason === 'not_found') return { error: 'Report not found.' }
    if (result.reason === 'not_open') return { error: 'Report is already resolved.' }
    if (result.reason === 'cannot_manage') return { error: 'Not allowed.' }
    return { error: 'Could not resolve the report.' }
  }

  revalidatePath('/admin/social/reports')
  revalidatePath('/feed')
  return { ok: true }
}

export type SocialFollowActionState = {
  error?: string
  ok?: boolean
}

/** Follow a member. Refused when canInteract fails (block / hidden / banned). */
export async function followUserAction(
  _prev: SocialFollowActionState,
  formData: FormData,
): Promise<SocialFollowActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const otherId = String(formData.get('userId') ?? '').trim()
  if (!otherId) return { error: 'Choose a member.' }

  const result = await followUser({
    followerUserId: gate.userId,
    followeeUserId: otherId,
  })
  if (!result.ok) {
    if (result.reason === 'blocked') return { error: 'You cannot follow this member.' }
    if (result.reason === 'cannot_interact' || result.reason === 'banned') {
      return { error: 'You cannot follow this member.' }
    }
    if (result.reason === 'self') return { error: 'You cannot follow yourself.' }
    return { error: 'Could not follow this member.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/following')
  revalidatePath('/feed/u')
  return { ok: true }
}

/** Unfollow a member. */
export async function unfollowUserAction(
  _prev: SocialFollowActionState,
  formData: FormData,
): Promise<SocialFollowActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const otherId = String(formData.get('userId') ?? '').trim()
  if (!otherId) return { error: 'Choose a member.' }

  const result = await unfollowUser(gate.userId, otherId)
  if (!result.ok) {
    if (result.reason === 'not_following') return { error: 'You are not following them.' }
    return { error: 'Could not unfollow this member.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/following')
  revalidatePath('/feed/u')
  return { ok: true }
}

export type SocialSaveActionState = {
  error?: string
  ok?: boolean
}

/** Save a post. Refused when canViewPost denies. */
export async function savePostAction(
  _prev: SocialSaveActionState,
  formData: FormData,
): Promise<SocialSaveActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Choose a post.' }

  const result = await savePost({ userId: gate.userId, postId })
  if (!result.ok) {
    if (result.reason === 'cannot_view') {
      return { error: 'You cannot save a post you cannot see.' }
    }
    if (result.reason === 'banned') return { error: 'You cannot save posts right now.' }
    return { error: 'Could not save this post.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/saved')
  revalidatePath('/feed/post')
  return { ok: true }
}

/** Remove a saved post bookmark. */
export async function unsavePostAction(
  _prev: SocialSaveActionState,
  formData: FormData,
): Promise<SocialSaveActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Choose a post.' }

  const result = await unsavePost(gate.userId, postId)
  if (!result.ok) {
    if (result.reason === 'not_saved') return { error: 'This post is not saved.' }
    return { error: 'Could not unsave this post.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/saved')
  revalidatePath('/feed/post')
  return { ok: true }
}

export type SocialPollActionState = {
  error?: string
  ok?: boolean
}

/** Vote on a poll. Unique (postId, userId); refused when closed or blocked. */
export async function votePollAction(
  _prev: SocialPollActionState,
  formData: FormData,
): Promise<SocialPollActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const postId = String(formData.get('postId') ?? '').trim()
  const optionId = String(formData.get('optionId') ?? '').trim()
  if (!postId || !optionId) return { error: 'Choose a poll option.' }

  const result = await votePoll({
    userId: gate.userId,
    postId,
    optionId,
  })
  if (!result.ok) {
    if (result.reason === 'closed') return { error: 'This poll is closed.' }
    if (result.reason === 'blocked' || result.reason === 'cannot_interact') {
      return { error: 'You cannot vote on this poll.' }
    }
    if (result.reason === 'cannot_view' || result.reason === 'not_found') {
      return { error: 'That poll is not available.' }
    }
    if (result.reason === 'invalid_option') return { error: 'Choose a valid option.' }
    if (result.reason === 'banned') return { error: 'You cannot vote while banned.' }
    return { error: 'Could not record your vote.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  return { ok: true }
}

/** Author closes a poll — further edits are refused. */
export async function closePollAction(
  _prev: SocialPollActionState,
  formData: FormData,
): Promise<SocialPollActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Choose a poll.' }

  const result = await closePoll({
    actorUserId: gate.userId,
    postId,
  })
  if (!result.ok) {
    if (result.reason === 'not_author') return { error: 'Only the author can close this poll.' }
    if (result.reason === 'not_found' || result.reason === 'not_poll') {
      return { error: 'That poll is not available.' }
    }
    return { error: 'Could not close this poll.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  return { ok: true }
}

/** Author edits an open poll. Closed polls are refused. */
export async function editPollAction(
  _prev: SocialPollActionState,
  formData: FormData,
): Promise<SocialPollActionState> {
  const gate = await requireSocialMemberWrite()
  if (!gate.ok) return { error: gate.error }

  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Choose a poll.' }

  const bodyRaw = formData.get('body')
  const body =
    bodyRaw == null ? undefined : sanitizeRichHtml(String(bodyRaw)).trim() || String(bodyRaw).trim()
  const pollOptionsRaw = String(formData.get('pollOptions') ?? '').trim()
  const options = pollOptionsRaw ? splitPollOptionInput(pollOptionsRaw) : undefined

  const result = await editPollPost({
    actorUserId: gate.userId,
    postId,
    body,
    options,
  })
  if (!result.ok) {
    if (result.reason === 'closed') {
      return { error: 'A closed poll cannot be edited.' }
    }
    if (result.reason === 'not_author') return { error: 'Only the author can edit this poll.' }
    if (result.reason === 'invalid') {
      return {
        error: `A poll needs ${POLL_OPTIONS_MIN}–${POLL_OPTIONS_MAX} distinct options.`,
      }
    }
    if (result.reason === 'not_found' || result.reason === 'not_poll') {
      return { error: 'That poll is not available.' }
    }
    return { error: 'Could not edit this poll.' }
  }

  revalidatePath('/feed')
  revalidatePath('/feed/post')
  return { ok: true }
}

/** Ban a member inside Social (sets bannedAt). */
export async function banSocialMemberAction(
  _prev: SocialModerationActionState,
  formData: FormData,
): Promise<SocialModerationActionState> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const userId = String(formData.get('userId') ?? '').trim()
  if (!userId) return { error: 'Missing member.' }

  const result = await banMember(
    { actorUserId, userId },
    { canManageReports: true },
  )
  if (!result.ok) {
    if (result.reason === 'cannot_manage') return { error: 'Not allowed.' }
    return { error: 'Could not ban the member.' }
  }

  revalidatePath('/admin/social/reports')
  revalidatePath('/admin/social/people')
  return { ok: true }
}

/** Clear Social bannedAt for a member. */
export async function unbanSocialMemberAction(
  _prev: SocialModerationActionState,
  formData: FormData,
): Promise<SocialModerationActionState> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const userId = String(formData.get('userId') ?? '').trim()
  if (!userId) return { error: 'Missing member.' }

  const result = await unbanMember(
    { actorUserId, userId },
    { canManageReports: true },
  )
  if (!result.ok) {
    if (result.reason === 'cannot_manage') return { error: 'Not allowed.' }
    if (result.reason === 'not_banned') return { error: 'That member is not banned.' }
    if (result.reason === 'not_found') return { error: 'Member not found.' }
    return { error: 'Could not unban the member.' }
  }

  revalidatePath('/admin/social/people')
  revalidatePath('/admin/social/reports')
  return { ok: true }
}

/** Staff hide or restore a post from the People admin list. */
export async function setSocialPostStaffHiddenAction(
  _prev: SocialModerationActionState,
  formData: FormData,
): Promise<SocialModerationActionState> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Missing post.' }
  const staffHidden = String(formData.get('staffHidden') ?? '') === '1'

  const result = await setPostStaffHidden(
    { actorUserId, postId, staffHidden },
    { canManagePosts: true },
  )
  if (!result.ok) {
    if (result.reason === 'cannot_manage') return { error: 'Not allowed.' }
    if (result.reason === 'not_found') return { error: 'Post not found.' }
    return { error: 'Could not update the post.' }
  }

  revalidatePath('/admin/social/people')
  revalidatePath('/admin/social/reports')
  revalidatePath('/admin/social/pending')
  revalidatePath('/feed')
  revalidatePath(`/feed/post/${postId}`)
  return { ok: true }
}

/** Approve a held post from /admin/social/pending. */
export async function approvePendingSocialPostAction(
  _prev: SocialModerationActionState,
  formData: FormData,
): Promise<SocialModerationActionState> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Missing post.' }

  const result = await approvePendingPost(
    { actorUserId, postId },
    { canManagePosts: true },
  )
  if (!result.ok) {
    if (result.reason === 'cannot_manage') return { error: 'Not allowed.' }
    if (result.reason === 'not_found') return { error: 'Post not found.' }
    return { error: 'Could not approve the post.' }
  }

  revalidatePath('/admin/social/pending')
  revalidatePath('/admin/social/people')
  revalidatePath('/feed')
  revalidatePath(`/feed/post/${postId}`)
  return { ok: true }
}

/** Reject a held post from /admin/social/pending (staff-hide). */
export async function rejectPendingSocialPostAction(
  _prev: SocialModerationActionState,
  formData: FormData,
): Promise<SocialModerationActionState> {
  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const postId = String(formData.get('postId') ?? '').trim()
  if (!postId) return { error: 'Missing post.' }

  const result = await rejectPendingPost(
    { actorUserId, postId },
    { canManagePosts: true },
  )
  if (!result.ok) {
    if (result.reason === 'cannot_manage') return { error: 'Not allowed.' }
    if (result.reason === 'not_found') return { error: 'Post not found.' }
    return { error: 'Could not reject the post.' }
  }

  revalidatePath('/admin/social/pending')
  revalidatePath('/admin/social/people')
  revalidatePath('/feed')
  revalidatePath(`/feed/post/${postId}`)
  return { ok: true }
}

export type SocialSettingsActionState = {
  error?: string
  ok?: boolean
  message?: string
}

/** Save composer/feed fields. Merges onto the loaded document (does not wipe 15c). */
export async function saveSocialSettingsAction(
  _prev: SocialSettingsActionState,
  formData: FormData,
): Promise<SocialSettingsActionState> {
  const site = await getSiteSettings()
  if (!isCatalogModuleEnabled(site, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const {
    decideSocialPackSettings,
    socialPackSettingsError,
    socialComposerSettingsFromForm,
  } = await import('./pack-settings')
  const { loadSocialModuleSettings, saveSocialModuleSettings } = await import('./settings')
  const loaded = await loadSocialModuleSettings()
  const decision = decideSocialPackSettings({
    ...loaded.settings,
    ...socialComposerSettingsFromForm(formData),
  })
  if (!decision.ok) return { error: socialPackSettingsError(decision.reason) }

  try {
    const saved = await saveSocialModuleSettings(decision.settings)
    revalidatePath('/admin/social')
    revalidatePath('/admin/social/settings')
    revalidatePath('/admin/social/people')
    revalidatePath('/admin/social/groups')
    revalidatePath('/admin/social/pages')
    revalidatePath('/admin/social/media')
    revalidatePath('/feed')
    return {
      ok: true,
      message: `Social settings saved (default audience ${saved.defaultPostAudience}).`,
    }
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : 'Could not save Social settings.',
    }
  }
}

/** Save people / reactions / reports fields. Merges onto the loaded document. */
export async function saveSocialPeopleSettingsAction(
  _prev: SocialSettingsActionState,
  formData: FormData,
): Promise<SocialSettingsActionState> {
  const site = await getSiteSettings()
  if (!isCatalogModuleEnabled(site, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const {
    decideSocialPackSettings,
    socialPackSettingsError,
    socialPeopleSettingsFromForm,
  } = await import('./pack-settings')
  const { loadSocialModuleSettings, saveSocialModuleSettings } = await import('./settings')
  const loaded = await loadSocialModuleSettings()
  const decision = decideSocialPackSettings({
    ...loaded.settings,
    ...socialPeopleSettingsFromForm(formData),
  })
  if (!decision.ok) return { error: socialPackSettingsError(decision.reason) }

  try {
    await saveSocialModuleSettings(decision.settings)
    revalidatePath('/admin/social')
    revalidatePath('/admin/social/people')
    revalidatePath('/admin/social/groups')
    revalidatePath('/admin/social/pages')
    revalidatePath('/admin/social/media')
    revalidatePath('/feed')
    return { ok: true, message: 'People and reactions settings saved.' }
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : 'Could not save people settings.',
    }
  }
}

/** Save groups pack fields. Merges onto the loaded document. */
export async function saveSocialGroupsSettingsAction(
  _prev: SocialSettingsActionState,
  formData: FormData,
): Promise<SocialSettingsActionState> {
  const site = await getSiteSettings()
  if (!isCatalogModuleEnabled(site, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const {
    decideSocialPackSettings,
    socialPackSettingsError,
    socialGroupsSettingsFromForm,
  } = await import('./pack-settings')
  const { loadSocialModuleSettings, saveSocialModuleSettings } = await import('./settings')
  const loaded = await loadSocialModuleSettings()
  const decision = decideSocialPackSettings({
    ...loaded.settings,
    ...socialGroupsSettingsFromForm(formData),
  })
  if (!decision.ok) return { error: socialPackSettingsError(decision.reason) }

  try {
    await saveSocialModuleSettings(decision.settings)
    revalidatePath('/admin/social')
    revalidatePath('/admin/social/groups')
    revalidatePath('/admin/social/pages')
    revalidatePath('/admin/social/media')
    revalidatePath('/feed/groups')
    return { ok: true, message: 'Groups settings saved.' }
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : 'Could not save groups settings.',
    }
  }
}

/** Save pages pack fields. Merges onto the loaded document. */
export async function saveSocialPagesSettingsAction(
  _prev: SocialSettingsActionState,
  formData: FormData,
): Promise<SocialSettingsActionState> {
  const site = await getSiteSettings()
  if (!isCatalogModuleEnabled(site, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const {
    decideSocialPackSettings,
    socialPackSettingsError,
    socialPagesSettingsFromForm,
  } = await import('./pack-settings')
  const { loadSocialModuleSettings, saveSocialModuleSettings } = await import('./settings')
  const loaded = await loadSocialModuleSettings()
  const decision = decideSocialPackSettings({
    ...loaded.settings,
    ...socialPagesSettingsFromForm(formData),
  })
  if (!decision.ok) return { error: socialPackSettingsError(decision.reason) }

  try {
    await saveSocialModuleSettings(decision.settings)
    revalidatePath('/admin/social')
    revalidatePath('/admin/social/groups')
    revalidatePath('/admin/social/pages')
    revalidatePath('/admin/social/media')
    revalidatePath('/feed/pages')
    return { ok: true, message: 'Pages settings saved.' }
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : 'Could not save pages settings.',
    }
  }
}

/** Save stories / albums / media / challenge fields. Merges onto the loaded document. */
export async function saveSocialMediaSettingsAction(
  _prev: SocialSettingsActionState,
  formData: FormData,
): Promise<SocialSettingsActionState> {
  const site = await getSiteSettings()
  if (!isCatalogModuleEnabled(site, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const {
    decideSocialPackSettings,
    socialPackSettingsError,
    socialMediaSettingsFromForm,
  } = await import('./pack-settings')
  const { loadSocialModuleSettings, saveSocialModuleSettings } = await import('./settings')
  const loaded = await loadSocialModuleSettings()
  const decision = decideSocialPackSettings({
    ...loaded.settings,
    ...socialMediaSettingsFromForm(formData),
  })
  if (!decision.ok) return { error: socialPackSettingsError(decision.reason) }

  try {
    await saveSocialModuleSettings(decision.settings)
    revalidatePath('/admin/social')
    revalidatePath('/admin/social/media')
    revalidatePath('/admin/social/groups')
    revalidatePath('/admin/social/pages')
    revalidatePath('/feed')
    revalidatePath('/feed/stories')
    return { ok: true, message: 'Stories, albums, media, and challenge settings saved.' }
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : 'Could not save media settings.',
    }
  }
}

/** Create a group category from `/admin/social/groups`. */
export async function createSocialGroupCategoryAction(
  _prev: SocialModerationActionState,
  formData: FormData,
): Promise<SocialModerationActionState> {
  const site = await getSiteSettings()
  if (!isCatalogModuleEnabled(site, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const name = String(formData.get('name') ?? '').trim()
  const slug = String(formData.get('slug') ?? '').trim() || undefined
  const kind = String(formData.get('kind') ?? '').trim()
  if (!name) return { error: 'Name the category.' }
  if (!kind) return { error: 'Choose a category kind.' }

  const result = await createGroupCategory({ name, slug, kind })
  if (!result.ok) {
    if (result.reason === 'invalid_kind') {
      return { error: 'Category kind must be general, team, or association.' }
    }
    if (result.reason === 'slug_taken') return { error: 'That category slug is taken.' }
    return { error: 'Could not create the category.' }
  }

  revalidatePath('/admin/social/groups')
  revalidatePath('/feed/groups')
  return { ok: true }
}

/** Verify or clear verifiedAt on a group. */
export async function setSocialGroupVerifiedAction(
  _prev: SocialModerationActionState,
  formData: FormData,
): Promise<SocialModerationActionState> {
  const site = await getSiteSettings()
  if (!isCatalogModuleEnabled(site, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const groupId = String(formData.get('groupId') ?? '').trim()
  if (!groupId) return { error: 'Missing group.' }
  const verified = String(formData.get('verified') ?? '') === '1'

  const result = await setGroupVerified(groupId, verified)
  if (!result.ok) {
    if (result.reason === 'not_found') return { error: 'Group not found.' }
    return { error: 'Could not update the group.' }
  }

  revalidatePath('/admin/social/groups')
  revalidatePath('/feed/groups')
  revalidatePath('/feed/g')
  return { ok: true }
}

/** Verify or clear verifiedAt on a page. */
export async function setSocialPageVerifiedAction(
  _prev: SocialModerationActionState,
  formData: FormData,
): Promise<SocialModerationActionState> {
  const site = await getSiteSettings()
  if (!isCatalogModuleEnabled(site, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }
  const verified = String(formData.get('verified') ?? '') === '1'

  const result = await setPageVerified(pageId, verified)
  if (!result.ok) {
    if (result.reason === 'not_found') return { error: 'Page not found.' }
    return { error: 'Could not update the page.' }
  }

  revalidatePath('/admin/social/pages')
  revalidatePath('/feed/pages')
  revalidatePath('/feed/p')
  return { ok: true }
}

async function userEmailIsVerified(userId: string): Promise<boolean> {
  const id = userId.trim()
  if (!id) return false
  try {
    const { db } = await import('@/core/db')
    const { sfUsers } = await import('@/core/db/schema')
    const { eq } = await import('drizzle-orm')
    const rows = await db
      .select({ emailVerified: sfUsers.emailVerified })
      .from(sfUsers)
      .where(eq(sfUsers.id, id))
      .limit(1)
    return rows[0]?.emailVerified === true
  } catch {
    return false
  }
}

async function lookupUserEmail(userId: string): Promise<string> {
  const id = userId.trim()
  if (!id) return ''
  try {
    const { db } = await import('@/core/db')
    const { sfUsers } = await import('@/core/db/schema')
    const { eq } = await import('drizzle-orm')
    const rows = await db
      .select({ email: sfUsers.email })
      .from(sfUsers)
      .where(eq(sfUsers.id, id))
      .limit(1)
    return typeof rows[0]?.email === 'string' ? rows[0].email.trim() : ''
  } catch {
    return ''
  }
}

/** Staff save on `/admin/social/pages/[id]`. Stays on admin; audits social.page.update. */
export async function adminUpdateSocialPageAction(
  _prev: SocialSettingsActionState,
  formData: FormData,
): Promise<SocialSettingsActionState> {
  const site = await getSiteSettings()
  if (!isCatalogModuleEnabled(site, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'edit')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }

  const { normalizeImageFrame, parseImageFrameJson } = await import(
    '@/modules/media/api.server'
  )
  const avatarMediaId = String(formData.get('avatarMediaId') ?? '').trim() || null
  const coverMediaId = String(formData.get('coverMediaId') ?? '').trim() || null
  const avatarFrameRaw = formData.get('avatarFrameJson')
  const coverFrameRaw = formData.get('coverFrameJson')
  const avatarFrame =
    avatarMediaId && avatarFrameRaw != null && String(avatarFrameRaw).trim()
      ? normalizeImageFrame(parseImageFrameJson(avatarFrameRaw))
      : avatarMediaId
        ? undefined
        : null
  const coverFrame =
    coverMediaId && coverFrameRaw != null && String(coverFrameRaw).trim()
      ? normalizeImageFrame(parseImageFrameJson(coverFrameRaw))
      : coverMediaId
        ? undefined
        : null

  const result = await adminUpdatePage(
    {
      pageId,
      actorUserId,
      name: String(formData.get('name') ?? ''),
      description: String(formData.get('description') ?? ''),
      categoryId: String(formData.get('categoryId') ?? '').trim() || null,
      avatarMediaId,
      ...(avatarFrame !== undefined ? { avatarFrame } : {}),
      coverMediaId,
      ...(coverFrame !== undefined ? { coverFrame } : {}),
      sitePageId: String(formData.get('sitePageId') ?? '').trim() || null,
      email: String(formData.get('email') ?? ''),
      telephone: String(formData.get('telephone') ?? ''),
      website: String(formData.get('website') ?? ''),
      whatsapp: String(formData.get('whatsapp') ?? ''),
      tiktok: String(formData.get('tiktok') ?? ''),
      instagram: String(formData.get('instagram') ?? ''),
    },
    { staffOverride: true },
  )
  if (!result.ok) {
    if (result.reason === 'not_found') return { error: 'Page not found.' }
    if (result.reason === 'unknown_category') return { error: 'Unknown category.' }
    if (result.reason === 'not_admin') return { error: 'Not allowed.' }
    if (result.reason === 'name_required') return { error: 'Enter a page name.' }
    if (result.reason === 'name_taken') return { error: 'That page name is taken.' }
    if (result.reason === 'invalid_email') {
      return { error: 'Enter a valid contact email.' }
    }
    if (result.reason === 'invalid_telephone') {
      return { error: 'Enter a valid telephone number.' }
    }
    if (result.reason === 'invalid_website') {
      return { error: 'Enter a valid website URL.' }
    }
    if (result.reason === 'invalid_whatsapp') {
      return { error: 'Enter a valid WhatsApp number or wa.me link.' }
    }
    if (result.reason === 'invalid_tiktok') {
      return { error: 'Enter a valid TikTok handle or URL.' }
    }
    if (result.reason === 'invalid_instagram') {
      return { error: 'Enter a valid Instagram handle or URL.' }
    }
    return { error: 'Could not save the page.' }
  }

  try {
    const { recordAdminAudit } = await import('@/core/audit')
    await recordAdminAudit({
      actorId: actorUserId,
      action: 'social.page.update',
      target: { type: 'social-page', id: result.page.id },
    })
  } catch {
    // Soft-fail — save already committed.
  }

  revalidatePath('/admin/social/pages')
  revalidatePath(`/admin/social/pages/${result.page.id}`)
  revalidatePath('/feed/pages')
  revalidatePath(`/feed/p/${result.page.id}`)
  revalidatePath(`/feed/p/${result.page.slug}`)
  return { ok: true, message: 'Page saved.' }
}

/** Staff delete on `/admin/social/pages/[id]`. Audits social.page.delete. */
export async function adminDeleteSocialPageAction(
  _prev: SocialSettingsActionState,
  formData: FormData,
): Promise<SocialSettingsActionState> {
  const site = await getSiteSettings()
  if (!isCatalogModuleEnabled(site, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'edit')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }

  const result = await deletePage(pageId, actorUserId, { staffOverride: true })
  if (!result.ok) {
    if (result.reason === 'not_found') return { error: 'Page not found.' }
    if (result.reason === 'not_allowed' || result.reason === 'not_owner') {
      return { error: 'Not allowed.' }
    }
    return { error: 'Could not delete the page.' }
  }

  try {
    const { recordAdminAudit } = await import('@/core/audit')
    await recordAdminAudit({
      actorId: actorUserId,
      action: 'social.page.delete',
      target: { type: 'social-page', id: result.page.id },
    })
  } catch {
    // Soft-fail — delete already committed.
  }

  revalidatePath('/admin/social/pages')
  revalidatePath('/admin/social/pages/handles')
  revalidatePath('/feed/pages')
  revalidatePath('/feed/p')
  return { ok: true, message: 'Page deleted.' }
}

/** Staff approve a pending page handle. Audits + slice 6 email trigger. */
export async function approveSocialPageHandleAction(
  _prev: SocialModerationActionState,
  formData: FormData,
): Promise<SocialModerationActionState> {
  const site = await getSiteSettings()
  if (!isCatalogModuleEnabled(site, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }

  const result = await approvePageHandle(pageId, actorUserId)
  if (!result.ok) {
    if (result.reason === 'taken') return { error: 'That handle is already taken.' }
    if (result.reason === 'reserved') return { error: 'That handle is reserved.' }
    if (result.reason === 'no_pending') return { error: 'No pending handle request.' }
    if (result.reason === 'not_found') return { error: 'Page not found.' }
    if (result.reason === 'not_active') return { error: 'Page is not active.' }
    return { error: 'Could not approve the handle.' }
  }

  try {
    const { recordAdminAudit } = await import('@/core/audit')
    await recordAdminAudit({
      actorId: actorUserId,
      action: 'social.page.handle.approve',
      target: { type: 'social-page', id: result.page.id },
    })
  } catch {
    // Soft-fail — approve already committed.
  }

  try {
    const { emitPageHandleRequestedEmail } = await import('./email')
    await emitPageHandleRequestedEmail({
      pageId: result.page.id,
      handle: result.handle,
      requesterUserId: result.pending.requesterUserId,
      status: 'active',
      requesterEmail: await lookupUserEmail(result.pending.requesterUserId),
    })
  } catch {
    // Soft-fail — approve already committed.
  }

  revalidatePath('/admin/social/pages')
  revalidatePath('/admin/social/pages/handles')
  revalidatePath(`/admin/social/pages/${result.page.id}`)
  revalidatePath('/feed/pages')
  revalidatePath(`/feed/p/${result.page.id}`)
  revalidatePath(`/feed/p/${result.page.slug}`)
  return { ok: true }
}

/** Staff reject a pending page handle. Audits + slice 6 email trigger. */
export async function rejectSocialPageHandleAction(
  _prev: SocialModerationActionState,
  formData: FormData,
): Promise<SocialModerationActionState> {
  const site = await getSiteSettings()
  if (!isCatalogModuleEnabled(site, MODULE_IDS.social)) {
    return { error: 'Social is disabled.' }
  }

  const session = await requireAdminArea('admin.social', 'manage')
  const actorUserId = session?.user?.id ? String(session.user.id).trim() : ''
  if (!actorUserId) {
    return { error: 'Sign in with Social admin access (Users → ACL) or as an app admin.' }
  }

  const pageId = String(formData.get('pageId') ?? '').trim()
  if (!pageId) return { error: 'Missing page.' }

  const result = await rejectPageHandle(pageId, actorUserId)
  if (!result.ok) {
    if (result.reason === 'no_pending') return { error: 'No pending handle request.' }
    if (result.reason === 'not_found') return { error: 'Page not found.' }
    return { error: 'Could not reject the handle.' }
  }

  try {
    const { recordAdminAudit } = await import('@/core/audit')
    await recordAdminAudit({
      actorId: actorUserId,
      action: 'social.page.handle.reject',
      target: { type: 'social-page', id: result.page.id },
    })
  } catch {
    // Soft-fail — reject already committed.
  }

  try {
    const { emitPageHandleRequestedEmail } = await import('./email')
    await emitPageHandleRequestedEmail({
      pageId: result.page.id,
      handle: result.pending.handle,
      requesterUserId: result.pending.requesterUserId,
      status: 'rejected',
      requesterEmail: await lookupUserEmail(result.pending.requesterUserId),
    })
  } catch {
    // Soft-fail — reject already committed.
  }

  revalidatePath('/admin/social/pages')
  revalidatePath('/admin/social/pages/handles')
  revalidatePath(`/admin/social/pages/${result.page.id}`)
  revalidatePath('/feed/pages')
  revalidatePath(`/feed/p/${result.page.id}`)
  return { ok: true }
}
