import Link from 'next/link'
import React from 'react'

import { withLocalePrefix } from '@/core/i18n/path'
import { FramedImage, type ImageFrame } from '@/modules/media/api'

import type { GroupRecord } from '../groups'
import { EntityCoverEditor } from './EntityCoverEditor'

/**
 * Group cover and name. Menus are `SocialEntityTabs`.
 * Groups have no avatar field. Used on the group wall when the header flag is
 * on, and by `social-entity-header`.
 */
export function SocialGroupHeader({
  locale,
  group,
  categoryName,
  memberCount,
  canEditCover,
  coverSrc,
  coverFrame,
}: {
  locale: string
  group: Pick<GroupRecord, 'id' | 'name' | 'coverMediaId' | 'visibility'>
  categoryName: string | null
  memberCount: number
  canEditCover: boolean
  coverSrc: string | null
  coverFrame: ImageFrame | null
}) {
  return (
    <header className="sf-social-entity-header">
      {canEditCover ? (
        <EntityCoverEditor
          kind="group"
          entityId={group.id}
          coverMediaId={group.coverMediaId}
          coverFrame={coverFrame}
          coverSrc={coverSrc}
          showEmptyPreview={false}
        />
      ) : coverSrc ? (
        <div className="sf-social-entity-cover">
          {coverFrame ? (
            <FramedImage
              src={coverSrc}
              frame={coverFrame}
              shape="wide"
              alt=""
              className="sf-social-entity-cover-frame"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={coverSrc} alt="" className="sf-social-entity-cover-img" />
          )}
        </div>
      ) : (
        <div
          className="sf-social-entity-cover sf-social-entity-cover-empty"
          aria-hidden="true"
        />
      )}
      <div className="sf-social-entity-header-body">
        <p className="sf-social-entity-crumb layout-muted">
          <Link href={withLocalePrefix('/feed/groups', locale)}>Groups</Link>
          {categoryName ? ` · ${categoryName}` : null}
        </p>
        <h1 className="sf-social-entity-title">{group.name}</h1>
        <p className="sf-social-entity-meta layout-muted">
          <span className="sf-social-entity-visibility">{group.visibility}</span>
          <span aria-hidden="true"> · </span>
          <span>
            {memberCount} member{memberCount === 1 ? '' : 's'}
          </span>
        </p>
      </div>
    </header>
  )
}
