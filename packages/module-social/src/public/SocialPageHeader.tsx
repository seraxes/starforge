import Link from 'next/link'
import React from 'react'

import { withLocalePrefix } from '@/core/i18n/path'
import {
  DEFAULT_IMAGE_FRAME,
  FramedImage,
  normalizeImageFrame,
  type ImageFrame,
} from '@/modules/media/api'

import { readEntityCoverFrame } from '../groups'
import type { PageRecord } from '../pages'
import { EntityCoverEditor } from './EntityCoverEditor'
import { PageAvatar } from './PageAvatar'
import { PageAvatarEditor } from './PageAvatarEditor'

export function pageCoverMediaSrc(coverMediaId: string | null | undefined): string {
  const id = (coverMediaId ?? '').trim()
  return id ? `/api/media/${encodeURIComponent(id)}` : ''
}

export function readPageAvatarFrame(
  extensions: Record<string, unknown> | null | undefined,
): ImageFrame {
  const raw = extensions?.avatarFrame
  return normalizeImageFrame(
    raw && typeof raw === 'object' ? raw : DEFAULT_IMAGE_FRAME,
  )
}

/**
 * Page cover, overlapping avatar, and name. Menus are `SocialEntityTabs`.
 * Used on the page wall when the header flag is on, and by `social-entity-header`.
 */
export function SocialPageHeader({
  locale,
  page,
  canManageSettings,
  canEditCover,
  activeHandle,
  likeCount,
}: {
  locale: string
  page: Pick<
    PageRecord,
    'id' | 'name' | 'coverMediaId' | 'avatarMediaId' | 'extensions' | 'verifiedAt'
  >
  canManageSettings: boolean
  canEditCover: boolean
  activeHandle: string | null
  likeCount: number
}) {
  const coverSrc = pageCoverMediaSrc(page.coverMediaId)
  const coverFrame = coverSrc ? readEntityCoverFrame(page.extensions) : null
  const avatarFrame = readPageAvatarFrame(page.extensions)

  const pageIdentity = (
    <div className="sf-social-page-header-identity">
      {canManageSettings ? (
        <PageAvatarEditor
          pageId={page.id}
          mediaId={page.avatarMediaId}
          frame={avatarFrame}
          size={88}
          className="sf-social-page-header-avatar"
          variant="header"
        />
      ) : (
        <PageAvatar
          mediaId={page.avatarMediaId}
          frame={avatarFrame}
          size={88}
          className="sf-social-page-header-avatar"
          alt=""
        />
      )}
      <div className="sf-social-entity-header-body">
        <p className="sf-social-entity-crumb layout-muted">
          <Link href={withLocalePrefix('/feed/pages', locale)}>Pages</Link>
        </p>
        <h1 className="sf-social-entity-title">
          {page.name}
          {page.verifiedAt ? (
            <span className="sf-social-entity-verified layout-muted">
              {' '}
              · verified
            </span>
          ) : null}
        </h1>
        <p className="sf-social-entity-meta layout-muted">
          {activeHandle ? (
            <span className="sf-social-entity-visibility">@{activeHandle}</span>
          ) : page.verifiedAt ? (
            <span className="sf-social-entity-visibility">verified</span>
          ) : (
            <span className="sf-social-entity-visibility">page</span>
          )}
          <span aria-hidden="true"> · </span>
          <span>
            {likeCount} {likeCount === 1 ? 'like' : 'likes'}
          </span>
        </p>
      </div>
    </div>
  )

  const coverBlock = canEditCover ? (
    <EntityCoverEditor
      kind="page"
      entityId={page.id}
      coverMediaId={page.coverMediaId}
      coverFrame={coverFrame}
      coverSrc={coverSrc || null}
      overlay={pageIdentity}
    />
  ) : (
    <div className="sf-social-page-header-cover-stack">
      {coverSrc ? (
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
      {pageIdentity}
    </div>
  )

  return (
    <header className="sf-social-entity-header sf-social-page-header">
      <div className="sf-social-page-header-cover">{coverBlock}</div>
    </header>
  )
}
