'use client'

import React, { useActionState, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import {
  DEFAULT_IMAGE_FRAME,
  FramedImage,
  normalizeImageFrame,
  type ImageFrame,
} from '@/modules/media/api'

import { entityImageEditDialog } from '../entity-image'
import {
  setGroupCoverAction,
  setPageCoverAction,
  type SocialFeedActionState,
} from '../actions'
import { SocialImageDialog, type ImageDialogRequest } from './SocialImageDialog'

const initial: SocialFeedActionState = {}

/**
 * Group / page header cover. Add opens the library popup; edit opens Adjust.
 * Apply saves. The crop does not sit inline under the cover.
 */
export function EntityCoverEditor({
  kind,
  entityId,
  coverMediaId,
  coverFrame,
  coverSrc,
  overlay,
  showEmptyPreview = true,
}: {
  kind: 'group' | 'page'
  entityId: string
  coverMediaId: string | null
  coverFrame: ImageFrame | null
  coverSrc: string | null
  /** Drawn on the cover only (page name). Stays off the upload form. */
  overlay?: React.ReactNode
  /** Groups hide the empty cover block until a cover exists. */
  showEmptyPreview?: boolean
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const action = kind === 'group' ? setGroupCoverAction : setPageCoverAction
  const [state, formAction, pending] = useActionState(action, initial)
  const [mediaId, setMediaId] = useState(coverMediaId ?? '')
  const [frame, setFrame] = useState<ImageFrame>(() =>
    normalizeImageFrame(coverFrame ?? DEFAULT_IMAGE_FRAME),
  )
  const [request, setRequest] = useState<ImageDialogRequest | null>(null)
  const nonce = useRef(0)

  useEffect(() => {
    if (!state.ok) return
    router.refresh()
  }, [state.ok, router])

  function persist(nextId: string, nextFrame: ImageFrame) {
    const formData = new FormData()
    formData.set(kind === 'group' ? 'groupId' : 'pageId', entityId)
    formData.set('coverMediaId', nextId)
    formData.set('coverFrameJson', JSON.stringify(normalizeImageFrame(nextFrame)))
    formAction(formData)
  }

  function openEditor() {
    nonce.current += 1
    setRequest({
      kind: entityImageEditDialog(mediaId),
      nonce: nonce.current,
    })
  }

  function resetDraft() {
    setRequest(null)
    setMediaId(coverMediaId ?? '')
    setFrame(normalizeImageFrame(coverFrame ?? DEFAULT_IMAGE_FRAME))
  }

  const showPreview = Boolean(coverSrc) || showEmptyPreview

  return (
    <div className="sf-social-entity-cover-edit">
      {showPreview ? (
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
            onClick={openEditor}
          >
            {coverSrc ? t('editCover') : t('addCover')}
          </button>
          {overlay}
        </div>
      ) : (
        <div className="sf-social-entity-cover-add">
          <button
            type="button"
            className="sf-social-btn"
            disabled={pending}
            onClick={openEditor}
          >
            {t('addCover')}
          </button>
        </div>
      )}
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
      <SocialImageDialog
        label={t('coverImage')}
        mediaId={mediaId}
        frame={frame}
        context={kind === 'group' ? 'social-group-cover' : 'social-page-cover'}
        shape="wide"
        request={request}
        disabled={pending}
        replaceLabel={t('replaceImage')}
        removeLabel={t('removeCover')}
        onMediaId={(id) => {
          setMediaId(id)
          if (id) setFrame(DEFAULT_IMAGE_FRAME)
        }}
        onApplyFrame={(next) => {
          setFrame(next)
          setRequest(null)
          persist(mediaId, next)
        }}
        onRemove={() => {
          setMediaId('')
          setFrame(DEFAULT_IMAGE_FRAME)
          setRequest(null)
          persist('', DEFAULT_IMAGE_FRAME)
        }}
        onClose={resetDraft}
      />
    </div>
  )
}
