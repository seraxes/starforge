'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import { type ImageFrame } from '@/modules/media/api'

import { updatePageSettingsAction, type SocialPageActionState } from '../actions'
import { PageAvatarEditor } from './PageAvatarEditor'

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

  useEffect(() => {
    setDesc(description)
  }, [description])

  useEffect(() => {
    if (state.ok) router.refresh()
  }, [state, router])

  useEffect(() => {
    if (window.location.hash !== '#page-settings') return
    document.getElementById('page-settings')?.scrollIntoView({ block: 'start' })
  }, [])

  return (
    <section
      id="page-settings"
      className="sf-social-page-settings-block"
      aria-label={t('pageOwnerSettingsAria')}
    >
      <h2 className="sf-social-section-heading">{t('pageOwnerSettingsTitle')}</h2>
      <PageAvatarEditor
        pageId={pageId}
        mediaId={avatarMediaId}
        frame={avatarFrame}
        size={56}
      />
      <form action={formAction} className="sf-social-page-settings-form">
        <input type="hidden" name="pageId" value={pageId} />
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
