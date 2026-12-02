/**
 * Who may see a member’s accepted-friends list on the member friends particle.
 *
 * `only_me` — that member only.
 * `friends` — the member and an accepted friend.
 * A blocked pair → null (render nothing). Everyone else → empty list (empty state).
 */

import type { FriendListVisibility } from './pack-settings'

export type MemberFriendsListDecision = {
  /** When false, the particle renders nothing (blocked pair). */
  show: boolean
  /** Accepted friend ids to render when `show` is true. Empty → empty state. */
  friendIds: string[]
}

export function decideMemberFriendsList(input: {
  ownerUserId: string
  viewerUserId: string | null
  visibility: FriendListVisibility
  viewerIsFriend: boolean
  blocked: boolean
  acceptedFriendIds: string[]
}): MemberFriendsListDecision {
  const owner = input.ownerUserId.trim()
  const viewer = input.viewerUserId?.trim() || ''
  if (!owner) {
    return { show: false, friendIds: [] }
  }
  if (input.blocked) {
    return { show: false, friendIds: [] }
  }
  if (viewer && viewer === owner) {
    return { show: true, friendIds: input.acceptedFriendIds }
  }
  if (input.visibility === 'only_me') {
    return { show: true, friendIds: [] }
  }
  if (input.visibility === 'friends' && input.viewerIsFriend) {
    return { show: true, friendIds: input.acceptedFriendIds }
  }
  return { show: true, friendIds: [] }
}
