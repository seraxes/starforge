'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import {
  DEFAULT_IMAGE_FRAME,
  FramedImage,
  MemberMediaPicker,
  normalizeImageFrame,
  type ImageFrame,
} from '@/modules/media/api'

import {
  setGroupCoverAction,
  setPageCoverAction,
  type SocialFeedActionState,
} from '../actions'

const initial: SocialFeedActionState = {}

/**
 * Group / page header cover: Upload → Adjust popup (pan + zoom) → Save.
 */
export function EntityCoverEditor({
  kind,
  entityId,
  coverMediaId,
  coverFrame,
  coverSrc,
}: {
  kind: 'group' | 'page'
  entityId: string
  coverMediaId: string | null
  coverFrame: ImageFrame | null
  coverSrc: string | null
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const action = kind === 'group' ? setGroupCoverAction : setPageCoverAction
  const [state, formAction, pending] = useActionState(action, initial)
  const [open, setOpen] = useState(false)
  const [mediaId, setMediaId] = useState(coverMediaId ?? '')
  const [frame, setFrame] = useState<ImageFrame>(() =>
    normalizeImageFrame(coverFrame ?? DEFAULT_IMAGE_FRAME),
  )

  useEffect(() => {
    if (!state.ok) return
    setOpen(false)
    router.refresh()
  }, [state.ok, router])

  useEffect(() => {
    setMediaId(coverMediaId ?? '')
    setFrame(normalizeImageFrame(coverFrame ?? DEFAULT_IMAGE_FRAME))
  }, [coverMediaId, coverFrame])

  return (
    <div className="sf-social-entity-cover-edit">
      <div className="sf-social-entity-cover-preview">
        {coverSrc ? (
          <FramedImage
            src={coverSrc}
            frame={normalizeImageFrame(coverFrame ?? DEFAULT_IMAGE_FRAME)}
            shape="wide"
            alt=""
            className="sf-social-entity-cover-frame"
          />
        ) : (
          <div className="sf-social-entity-cover sf-social-entity-cover-empty" aria-hidden="true" />
        )}
        <button
          type="button"
          className="sf-social-btn sf-social-entity-cover-btn"
          disabled={pending}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? t('close') : coverSrc ? t('editCover') : t('addCover')}
        </button>
      </div>

      {open ? (
        <form action={formAction} className="sf-social-entity-cover-form">
          <input type="hidden" name={kind === 'group' ? 'groupId' : 'pageId'} value={entityId} />
          <input type="hidden" name="coverMediaId" value={mediaId} />
          <input type="hidden" name="coverFrameJson" value={JSON.stringify(frame)} />
          <MemberMediaPicker
            label={t('coverImage')}
            value={mediaId}
            onChange={(id) => {
              setMediaId(id)
              if (id) setFrame(DEFAULT_IMAGE_FRAME)
            }}
            frame={frame}
            onFrameChange={setFrame}
            context={kind === 'group' ? 'social-group-cover' : 'social-page-cover'}
            chrome="public"
            shape="wide"
            disabled={pending}
            hint={t('coverImageHint')}
          />
          <div className="sf-social-entity-cover-actions">
            <button
              type="button"
              className="sf-social-btn sf-social-btn-ghost"
              disabled={pending}
              onClick={() => {
                setMediaId('')
                setFrame(DEFAULT_IMAGE_FRAME)
              }}
            >
              {t('removeCover')}
            </button>
            <button
              type="submit"
              className="sf-social-btn sf-social-btn-primary"
              disabled={pending}
            >
              {pending ? t('saving') : t('saveCover')}
            </button>
          </div>
          {state.error ? (
            <p className="sf-social-inline-error" role="alert">
              {state.error}
            </p>
          ) : null}
        </form>
      ) : null}
    </div>
  )
}
