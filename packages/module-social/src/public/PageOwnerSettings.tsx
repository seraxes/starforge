'use client'

import React, { useActionState, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import { type ImageFrame } from '@/modules/media/api'

import { updatePageSettingsAction, type SocialPageActionState } from '../actions'
import type { PageContactFields } from '../page-contact'
import { PageAvatarEditor } from './PageAvatarEditor'

const initial: SocialPageActionState = {}

type PageOwnerSettingsProps = {
  pageId: string
  name: string
  description: string
  contact: PageContactFields
  avatarMediaId: string | null
  avatarFrame: ImageFrame | null
}

function pageOwnerSettingsKey(props: PageOwnerSettingsProps): string {
  return [
    props.pageId,
    props.name,
    props.description,
    props.contact.email,
    props.contact.telephone,
    props.contact.website,
    props.contact.whatsapp,
    props.contact.tiktok,
    props.contact.instagram,
  ].join('\0')
}

/** Remount after saved props arrive so controlled fields keep the new values. */
export function PageOwnerSettings(props: PageOwnerSettingsProps) {
  return <PageOwnerSettingsInner key={pageOwnerSettingsKey(props)} {...props} />
}

/** Owner / page admin / staff settings: name, description, contact, avatar. */
function PageOwnerSettingsInner({
  pageId,
  name,
  description,
  contact,
  avatarMediaId,
  avatarFrame,
}: PageOwnerSettingsProps) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const [state, formAction, pending] = useActionState(
    updatePageSettingsAction,
    initial,
  )
  const [pageName, setPageName] = useState(name)
  const [desc, setDesc] = useState(description)
  const [email, setEmail] = useState(contact.email)
  const [telephone, setTelephone] = useState(contact.telephone)
  const [website, setWebsite] = useState(contact.website)
  const [whatsapp, setWhatsapp] = useState(contact.whatsapp)
  const [tiktok, setTiktok] = useState(contact.tiktok)
  const [instagram, setInstagram] = useState(contact.instagram)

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
          <span>{t('pageWizardNameLabel')}</span>
          <input
            type="text"
            name="name"
            maxLength={120}
            required
            value={pageName}
            disabled={pending}
            onChange={(event) => setPageName(event.target.value)}
          />
        </label>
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
        <p className="sf-social-page-settings-lede">
          {t('pageOwnerSettingsContactLede')}
        </p>
        <label className="sf-social-field">
          <span>{t('pageWizardEmailLabel')}</span>
          <input
            type="email"
            name="email"
            autoComplete="email"
            value={email}
            disabled={pending}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="sf-social-field">
          <span>{t('pageWizardTelephoneLabel')}</span>
          <input
            type="tel"
            name="telephone"
            autoComplete="tel"
            value={telephone}
            disabled={pending}
            onChange={(event) => setTelephone(event.target.value)}
          />
        </label>
        <label className="sf-social-field">
          <span>{t('pageWizardWebsiteLabel')}</span>
          <input
            type="url"
            name="website"
            autoComplete="url"
            value={website}
            disabled={pending}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </label>
        <label className="sf-social-field">
          <span>{t('pageWizardWhatsappLabel')}</span>
          <input
            type="text"
            name="whatsapp"
            autoComplete="off"
            value={whatsapp}
            disabled={pending}
            onChange={(event) => setWhatsapp(event.target.value)}
          />
        </label>
        <label className="sf-social-field">
          <span>{t('pageWizardTiktokLabel')}</span>
          <input
            type="text"
            name="tiktok"
            autoComplete="off"
            value={tiktok}
            disabled={pending}
            onChange={(event) => setTiktok(event.target.value)}
          />
        </label>
        <label className="sf-social-field">
          <span>{t('pageWizardInstagramLabel')}</span>
          <input
            type="text"
            name="instagram"
            autoComplete="off"
            value={instagram}
            disabled={pending}
            onChange={(event) => setInstagram(event.target.value)}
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
