'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import {
  DEFAULT_IMAGE_FRAME,
  MemberMediaPicker,
  normalizeImageFrame,
  type ImageFrame,
} from '@/modules/media/api'

import { updatePageSettingsAction, type SocialPageActionState } from '../actions'
import { PageAvatar } from './PageAvatar'

const initial: SocialPageActionState = {}

/** Owner settings: description + avatar (setup checklist targets). */
export function PageOwnerSettings({
  pageId,
  description,
  avatarMediaId,
  avatarFrame,
}: {
  pageId: string
  description: string
  avatarMediaId: string | null
  avatarFrame: ImageFrame | null
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [state, formAction, pending] = useActionState(
    updatePageSettingsAction,
    initial,
  )
  const [desc, setDesc] = useState(description)
  const [avatarId, setAvatarId] = useState(avatarMediaId ?? '')
  const [frame, setFrame] = useState<ImageFrame>(
    normalizeImageFrame(avatarFrame ?? DEFAULT_IMAGE_FRAME),
  )

  useEffect(() => {
    setDesc(description)
  }, [description])

  useEffect(() => {
    setAvatarId(avatarMediaId ?? '')
    setFrame(normalizeImageFrame(avatarFrame ?? DEFAULT_IMAGE_FRAME))
  }, [avatarMediaId, avatarFrame])

  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state, router])

  return (
    <section
      id="page-settings"
      className="sf-social-page-settings-block"
      aria-label={t('pageOwnerSettingsAria')}
    >
      <h2 className="sf-social-section-heading">{t('pageOwnerSettingsTitle')}</h2>
      <form action={formAction} className="sf-social-page-settings-form">
        <input type="hidden" name="pageId" value={pageId} />
        <input type="hidden" name="avatarMediaId" value={avatarId} />
        <input
          type="hidden"
          name="avatarFrameJson"
          value={JSON.stringify(frame)}
        />
        <label className="sf-social-field">
          <span>{t('pageWizardDescriptionLabel')}</span>
          <textarea
            name="description"
            rows={3}
            maxLength={500}
            value={desc}
            disabled={pending}
            onChange={(event) => setDesc(event.target.value)}
          />
        </label>
        <div className="sf-social-page-settings-avatar">
          <MemberMediaPicker
            label={t('pageWizardAvatarLabel')}
            value={avatarId}
            onChange={(id) => {
              setAvatarId(id)
              if (id) setFrame(DEFAULT_IMAGE_FRAME)
            }}
            frame={frame}
            onFrameChange={(next: ImageFrame) =>
              setFrame(normalizeImageFrame(next))
            }
            context="social-page-avatar"
            chrome="public"
            shape="circle"
            hint={t('pageWizardAvatarHint')}
            disabled={pending}
          />
          <PageAvatar mediaId={avatarId || null} frame={frame} size={56} />
        </div>
        {state.error ? (
          <p className="sf-social-inline-error" role="alert">
            {state.error}
          </p>
        ) : null}
        {state.ok ? (
          <p className="sf-social-inline-ok" role="status">
            {t('pageSettingsSaved')}
          </p>
        ) : null}
        <button type="submit" className="sf-social-btn" disabled={pending}>
          {pending ? t('saving') : t('save')}
        </button>
      </form>
    </section>
  )
}
