import React from 'react'

import type { AccessViewer } from '@/core/acl/access'
import { PublicProfile, type Persona } from '@/modules/profiles/api.server'

import { findFollow } from '../follows-store'
import { areBlocked } from '../friends-store'
import { getMemberBannedAt, isMemberAccountHidden } from '../members-store'
import { formatMutualFriendCount } from '../people'
import { countMutualFriendsBetween } from '../people-store'
import { FollowButton, UnfollowButton } from './FollowActions'
import { SocialMemberHeaderMenu } from './SocialMemberHeaderMenu'

type Props = {
  locale: string
  persona: Persona
  memberSince: Date
  viewer: AccessViewer
  sessionUserId: string
}

/**
 * Member header: cover, identity, follow, mutual, admin edit, and section menu.
 * Used on the member page when `showMemberProfileOnPage` is on, and by the
 * `social-header` particle. Personal info is `social-intro`. Friends is
 * `social-member-friends`. Albums is `social-member-albums`.
 */
export async function SocialMemberProfileBlock({
  locale,
  persona,
  memberSince,
  viewer,
  sessionUserId,
}: Props) {
  const ownerUserId = persona.userId
  const viewerId = viewer.userId?.trim() || null

  const [blocked, viewerHidden, ownerHidden, viewerBannedAt, ownerBannedAt] =
    viewerId && viewerId !== ownerUserId
      ? await Promise.all([
          areBlocked(viewerId, ownerUserId),
          isMemberAccountHidden(viewerId),
          isMemberAccountHidden(ownerUserId),
          getMemberBannedAt(viewerId),
          getMemberBannedAt(ownerUserId),
        ])
      : [false, false, false, null, null]
  const interact = {
    isBlocked: blocked,
    actorHidden: viewerHidden,
    otherHidden: ownerHidden,
    actorBannedAt: viewerBannedAt,
    otherBannedAt: ownerBannedAt,
  }

  const existingFollow =
    sessionUserId && sessionUserId !== ownerUserId
      ? await findFollow(sessionUserId, ownerUserId)
      : null
  const canOfferFollow =
    Boolean(sessionUserId) &&
    sessionUserId !== ownerUserId &&
    !interact.isBlocked &&
    !interact.actorHidden &&
    !interact.otherHidden

  const mutualFriendCount =
    sessionUserId && sessionUserId !== ownerUserId && !interact.isBlocked
      ? await countMutualFriendsBetween(sessionUserId, ownerUserId)
      : 0
  const mutualLabel = formatMutualFriendCount(mutualFriendCount)

  const followControl = canOfferFollow ? (
    existingFollow ? (
      <UnfollowButton userId={ownerUserId} />
    ) : (
      <FollowButton userId={ownerUserId} />
    )
  ) : null

  return (
    <div className="sf-social-member-header">
      <PublicProfile
        persona={persona}
        locale={locale}
        memberSince={memberSince}
        section="header"
        adminEditHref={
          viewer.isAppAdmin ? `/admin/profiles/${persona.userId}` : undefined
        }
        underName={
          mutualLabel ? (
            <p className="sf-social-member-mutual layout-muted" aria-label="Mutual friends">
              {mutualLabel}
            </p>
          ) : null
        }
        headerExtra={followControl}
      />
      <SocialMemberHeaderMenu />
    </div>
  )
}
