import React from 'react'
import Link from 'next/link'

import type { AccessViewer } from '@/core/acl/access'
import { withLocalePrefix } from '@/core/i18n/path'
import { getPersonas, personaMediaSrc } from '@/modules/profiles/api.server'

import { listAcceptedFriends } from '../feed-store'
import { areBlocked, areFriends } from '../friends-store'
import { decideMemberFriendsList } from '../member-friends'
import type { FriendListVisibility } from '../pack-settings'
import { memberFeedHref } from '../posts'

type Props = {
  locale: string
  ownerUserId: string
  sessionUserId: string
  viewer: AccessViewer
  visibility: FriendListVisibility
  emptyMessage: string
  limit: number
}

/**
 * Route member’s accepted friends inside `#sf-member-friends`.
 * Visibility follows `friendListVisibility`. Blocked pairs render nothing.
 */
export async function SocialMemberFriendsBlock({
  locale,
  ownerUserId,
  sessionUserId,
  viewer,
  visibility,
  emptyMessage,
  limit,
}: Props) {
  const viewerId = sessionUserId.trim()
  const owner = ownerUserId.trim()
  if (!owner) return null

  const [blocked, viewerIsFriend] =
    viewerId && viewerId !== owner
      ? await Promise.all([areBlocked(viewerId, owner), areFriends(viewerId, owner)])
      : [false, false]

  const accepted = await listAcceptedFriends(owner, limit)
  const acceptedFriendIds = accepted.map((row) => row.userId)
  const decided = decideMemberFriendsList({
    ownerUserId: owner,
    viewerUserId: viewerId || null,
    visibility,
    viewerIsFriend,
    blocked,
    acceptedFriendIds,
  })

  if (!decided.show) return null

  const visibleRows = accepted.filter((row) => decided.friendIds.includes(row.userId))
  const personas =
    visibleRows.length > 0
      ? await getPersonas(
          visibleRows.map((row) => row.userId),
          viewer,
        )
      : new Map()

  return (
    <div id="sf-member-friends" className="sf-social-member-friends">
      {visibleRows.length === 0 ? (
        <p className="layout-muted">{emptyMessage}</p>
      ) : (
        <ul className="sf-social-friends-list">
          {visibleRows.map((friend) => {
            const persona = personas.get(friend.userId)
            const name =
              persona?.displayName?.trim() ||
              (persona?.handle ? `@${persona.handle}` : friend.userId)
            const handle = persona?.handle?.trim() || ''
            const href = handle
              ? withLocalePrefix(memberFeedHref(handle), locale)
              : persona?.href
                ? withLocalePrefix(persona.href, locale)
                : withLocalePrefix('/feed', locale)
            const avatar = personaMediaSrc(persona?.avatarMediaId)
            return (
              <li key={friend.friendshipId} className="sf-social-friends-item">
                <Link href={href} className="sf-social-friends-link">
                  {avatar ? (
                    <img
                      src={avatar}
                      alt=""
                      width={40}
                      height={40}
                      className="sf-social-friends-avatar"
                    />
                  ) : (
                    <span className="sf-social-friends-avatar sf-social-friends-avatar-empty">
                      {name.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className="sf-social-friends-name">{name}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
