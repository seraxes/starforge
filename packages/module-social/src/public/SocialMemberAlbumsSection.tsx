import React from 'react'

import type { AccessViewer } from '@/core/acl'
import type { Persona } from '@/modules/profiles/api.server'

import { canViewAlbum } from '../albums'
import { listAlbumItems, listAlbumsForOwner } from '../albums-store'
import { areBlocked, areFriends } from '../friends-store'
import { memberAlbumsViewerIsOwner } from '../member-albums'
import { getMemberBannedAt, isMemberAccountHidden } from '../members-store'
import { viewerMayModerateSocialContent } from '../staff-grant'
import { AlbumList, CreateAlbumForm } from './AlbumActions'

type Props = {
  persona: Persona
  viewer: AccessViewer
  sessionUserId: string
}

/**
 * Route member’s albums inside `#sf-member-albums`.
 * Used by the `social-member-albums` particle. Does not replace `social-albums`.
 */
export async function SocialMemberAlbumsSection({
  persona,
  viewer,
  sessionUserId,
}: Props) {
  const ownerUserId = persona.userId
  const viewerId = viewer.userId?.trim() || null
  const isOwner = memberAlbumsViewerIsOwner(sessionUserId, ownerUserId)

  const allAlbums = await listAlbumsForOwner('user', ownerUserId)
  const staff =
    viewerId && viewerId !== ownerUserId
      ? await viewerMayModerateSocialContent(viewerId)
      : false
  const [
    blocked,
    friends,
    viewerHidden,
    ownerHidden,
    viewerBannedAt,
    ownerBannedAt,
  ] =
    viewerId && viewerId !== ownerUserId
      ? await Promise.all([
          areBlocked(viewerId, ownerUserId),
          areFriends(viewerId, ownerUserId),
          isMemberAccountHidden(viewerId),
          isMemberAccountHidden(ownerUserId),
          getMemberBannedAt(viewerId),
          getMemberBannedAt(ownerUserId),
        ])
      : [false, false, false, false, null, null]
  const interact = {
    isBlocked: blocked,
    actorHidden: viewerHidden,
    otherHidden: ownerHidden,
    actorBannedAt: viewerBannedAt,
    otherBannedAt: ownerBannedAt,
  }
  const visibleAlbums = allAlbums.filter((album) =>
    canViewAlbum(album, {
      viewerUserId: viewerId || '',
      interact,
      areFriends: friends,
      canManagePosts: staff,
    }),
  )
  const itemsByAlbum = new Map(
    await Promise.all(
      visibleAlbums.map(async (album) => [album.id, await listAlbumItems(album.id)] as const),
    ),
  )

  return (
    <section
      id="sf-member-albums"
      className="sf-social-member-albums"
      aria-label="Albums"
    >
      <h2 className="sf-social-section-heading">Albums</h2>
      {isOwner ? <CreateAlbumForm ownerType="user" ownerId={ownerUserId} /> : null}
      <AlbumList
        albums={visibleAlbums}
        itemsByAlbum={itemsByAlbum}
        canManage={isOwner || staff}
      />
    </section>
  )
}
