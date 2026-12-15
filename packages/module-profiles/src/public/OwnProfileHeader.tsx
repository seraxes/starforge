'use client'

import React, { useActionState, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import {
  DEFAULT_IMAGE_FRAME,
  FramedImage,
  MemberMediaPicker,
  mediaFrameSrc,
  normalizeImageFrame,
  type ImageFrame,
} from '@/modules/media/api'

import { saveOwnProfileImageAction } from '../actions'
import { ProfileAvatarMenu } from '../components/ProfileAvatarMenu'
import type { ProfilesActionState } from '../types'

const initial: ProfilesActionState = {}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const letters =
    (parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')
  return letters.toUpperCase() || '?'
}

type OpenPanel = 'avatar' | 'cover' | null

/**
 * Own member header: cover and photo edit open here.
 * Save writes only that image. The profile form stays on Edit profile.
 */
export function OwnProfileHeader({
  displayName,
  handle,
  headline,
  avatarMediaId,
  avatarFrame,
  coverMediaId,
  coverFrame,
  editProfileHref,
  adminEditHref,
  underName,
  headerExtra,
}: {
  displayName: string
  handle: string
  headline: string | null
  avatarMediaId: string
  avatarFrame: ImageFrame
  coverMediaId: string
  coverFrame: ImageFrame | null
  editProfileHref: string
  adminEditHref?: string
  underName?: React.ReactNode
  headerExtra?: React.ReactNode
}) {
  const t = useTranslations('product:profiles')
  const router = useRouter()
  const [state, formAction, pending] = useActionState(saveOwnProfileImageAction, initial)
  const handledSave = useRef<ProfilesActionState | null>(null)
  const [open, setOpen] = useState<OpenPanel>(null)
  const [avatarId, setAvatarId] = useState(avatarMediaId)
  const [coverId, setCoverId] = useState(coverMediaId)
  const [avatarCrop, setAvatarCrop] = useState<ImageFrame>(() => normalizeImageFrame(avatarFrame))
  const [coverCrop, setCoverCrop] = useState<ImageFrame>(() =>
    normalizeImageFrame(coverFrame ?? DEFAULT_IMAGE_FRAME),
  )

  useEffect(() => {
    if (!state.ok || handledSave.current === state) return
    handledSave.current = state
    setOpen(null)
    router.refresh()
  }, [state, router])

  const savedAvatarSrc = avatarMediaId ? mediaFrameSrc(avatarMediaId) : ''
  const savedCoverSrc = coverMediaId ? mediaFrameSrc(coverMediaId) : ''
  const editing = open === 'avatar' ? 'avatar' : open === 'cover' ? 'cover' : null
  const mediaId = editing === 'avatar' ? avatarId : coverId
  const frame = editing === 'avatar' ? avatarCrop : coverCrop

  function toggle(next: Exclude<OpenPanel, null>) {
    if (open === next) {
      setOpen(null)
      return
    }
    if (next === 'avatar') {
      setAvatarId(avatarMediaId)
      setAvatarCrop(normalizeImageFrame(avatarFrame))
    } else {
      setCoverId(coverMediaId)
      setCoverCrop(normalizeImageFrame(coverFrame ?? DEFAULT_IMAGE_FRAME))
    }
    setOpen(next)
  }

  return (
    <>
      <div className="sf-profile-cover">
        {savedCoverSrc ? (
          <FramedImage
            src={savedCoverSrc}
            frame={normalizeImageFrame(coverFrame ?? DEFAULT_IMAGE_FRAME)}
            shape="wide"
            alt=""
            className="sf-profile-cover-frame"
          />
        ) : null}
        <button
          type="button"
          className="sf-profile-btn sf-profile-cover-edit"
          aria-expanded={open === 'cover'}
          disabled={pending}
          onClick={() => toggle('cover')}
        >
          {open === 'cover' ? t('cancel') : savedCoverSrc ? t('editCover') : t('addCover')}
        </button>
      </div>
      <header className="sf-profile-head">
        <ProfileAvatarMenu onEdit={() => toggle('avatar')}>
          <div className="sf-profile-avatar" aria-hidden={savedAvatarSrc ? undefined : true}>
            {savedAvatarSrc ? (
              <FramedImage
                src={savedAvatarSrc}
                frame={normalizeImageFrame(avatarFrame)}
                shape="circle"
                alt={displayName}
              />
            ) : (
              <span>{initials(displayName)}</span>
            )}
          </div>
        </ProfileAvatarMenu>
        <div className="sf-profile-id">
          <h1>{displayName}</h1>
          {underName ? <div className="sf-profile-under-name">{underName}</div> : null}
          <p className="sf-profile-handle">@{handle}</p>
          {headline ? <p className="sf-profile-headline">{headline}</p> : null}
        </div>
        <div className="sf-profile-actions">
          {headerExtra}
          <Link href={editProfileHref} className="sf-profile-btn">
            {t('editProfile')}
          </Link>
          {adminEditHref ? (
            <Link href={adminEditHref} className="sf-profile-btn sf-profile-btn--ghost">
              {t('editInAdmin')}
            </Link>
          ) : null}
        </div>
      </header>
      {editing ? (
        <form action={formAction} className="sf-profile-image-edit">
          <input type="hidden" name="kind" value={editing} />
          <input type="hidden" name="mediaId" value={mediaId} />
          <input type="hidden" name="frameJson" value={JSON.stringify(frame)} />
          <MemberMediaPicker
            key={editing}
            label={editing === 'avatar' ? t('editAvatar') : t('editCover')}
            value={mediaId}
            onChange={(id) => {
              if (editing === 'avatar') {
                setAvatarId(id)
                if (id) setAvatarCrop(DEFAULT_IMAGE_FRAME)
              } else {
                setCoverId(id)
                if (id) setCoverCrop(DEFAULT_IMAGE_FRAME)
              }
            }}
            frame={frame}
            onFrameChange={editing === 'avatar' ? setAvatarCrop : setCoverCrop}
            context={editing === 'avatar' ? 'profile-avatar' : 'profile-cover'}
            shape={editing === 'avatar' ? 'circle' : 'wide'}
            chrome="public"
            disabled={pending}
            hint={t('imageEditHint')}
          />
          <div className="sf-profile-image-edit-actions">
            <button
              type="button"
              className="sf-public-btn sf-public-btn-ghost"
              disabled={pending}
              onClick={() => {
                if (editing === 'avatar') {
                  setAvatarId('')
                  setAvatarCrop(DEFAULT_IMAGE_FRAME)
                } else {
                  setCoverId('')
                  setCoverCrop(DEFAULT_IMAGE_FRAME)
                }
              }}
            >
              {t('remove')}
            </button>
            <button
              type="button"
              className="sf-public-btn sf-public-btn-ghost"
              disabled={pending}
              onClick={() => setOpen(null)}
            >
              {t('cancel')}
            </button>
            <button type="submit" className="sf-public-btn sf-public-btn-primary" disabled={pending}>
              {pending ? t('saving') : t('save')}
            </button>
          </div>
          {state.error ? (
            <p className="admin-inline-error" role="alert">
              {state.error}
            </p>
          ) : null}
        </form>
      ) : null}
    </>
  )
}
