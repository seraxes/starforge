'use client'

import React, { useActionState, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import {
  DEFAULT_IMAGE_FRAME,
  normalizeImageFrame,
  type ImageFrame,
} from '@/modules/media/api'

import { updatePageSettingsAction, type SocialPageActionState } from '../actions'
import { entityImageEditDialog } from '../entity-image'
import { PageAvatar } from './PageAvatar'
import { SocialImageDialog, type ImageDialogRequest } from './SocialImageDialog'

const initial: SocialPageActionState = {}

/**
 * Page avatar. Add opens the library popup; edit opens Adjust. Apply saves.
 */
export function PageAvatarEditor({
  pageId,
  mediaId: savedMediaId,
  frame: savedFrame,
  size = 72,
  className,
  variant = 'settings',
}: {
  pageId: string
  mediaId: string | null
  frame: ImageFrame | null
  size?: number
  className?: string
  variant?: 'header' | 'settings'
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [state, formAction, pending] = useActionState(updatePageSettingsAction, initial)
  const [mediaId, setMediaId] = useState(savedMediaId ?? '')
  const [frame, setFrame] = useState<ImageFrame>(() =>
    normalizeImageFrame(savedFrame ?? DEFAULT_IMAGE_FRAME),
  )
  const [request, setRequest] = useState<ImageDialogRequest | null>(null)
  const nonce = useRef(0)
  const savedId = (savedMediaId ?? '').trim()

  useEffect(() => {
    if (!state.ok) return
    router.refresh()
  }, [state.ok, router])

  function persist(nextId: string, nextFrame: ImageFrame) {
    const formData = new FormData()
    formData.set('pageId', pageId)
    formData.set('avatarMediaId', nextId)
    formData.set('avatarFrameJson', JSON.stringify(normalizeImageFrame(nextFrame)))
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
    setMediaId(savedMediaId ?? '')
    setFrame(normalizeImageFrame(savedFrame ?? DEFAULT_IMAGE_FRAME))
  }

  const label = savedId ? t('pageEditAvatar') : t('pageAddAvatar')
  const dialog = (
    <SocialImageDialog
      label={t('pageWizardAvatarLabel')}
      mediaId={mediaId}
      frame={frame}
      context="social-page-avatar"
      shape="circle"
      request={request}
      disabled={pending}
      replaceLabel={t('replaceImage')}
      removeLabel={t('removeAvatar')}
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
  )

  if (variant === 'header') {
    return (
      <>
        <button
          type="button"
          className={['sf-social-page-avatar-edit', className].filter(Boolean).join(' ')}
          disabled={pending}
          aria-label={label}
          onClick={openEditor}
        >
          {savedId ? (
            <PageAvatar mediaId={savedId} frame={savedFrame} size={size} alt="" />
          ) : (
            <span
              className="sf-social-page-avatar sf-social-page-avatar-empty"
              style={{
                width: size,
                height: size,
                ['--sf-social-page-avatar-size' as string]: `${size}px`,
              }}
              aria-hidden="true"
            />
          )}
        </button>
        {state.error ? (
          <p className="sf-social-inline-error" role="alert">
            {state.error}
          </p>
        ) : null}
        {dialog}
      </>
    )
  }

  return (
    <div className="sf-social-page-settings-avatar">
      <button
        type="button"
        className="sf-social-page-avatar-edit"
        disabled={pending}
        aria-label={label}
        onClick={openEditor}
      >
        {savedId ? (
          <PageAvatar mediaId={savedId} frame={frame} size={size} alt="" />
        ) : (
          <span
            className="sf-social-page-avatar sf-social-page-avatar-empty"
            style={{
              width: size,
              height: size,
              ['--sf-social-page-avatar-size' as string]: `${size}px`,
            }}
            aria-hidden="true"
          />
        )}
      </button>
      <button type="button" className="sf-social-btn" disabled={pending} onClick={openEditor}>
        {label}
      </button>
      {state.error ? (
        <p className="sf-social-inline-error" role="alert">
          {state.error}
        </p>
      ) : null}
      {dialog}
    </div>
  )
}
