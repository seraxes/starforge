'use client'

import React, { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'

import { withLocalePrefix } from '@/core/i18n/path'
import {
  DEFAULT_IMAGE_FRAME,
  FramedImage,
  MemberMediaPicker,
  normalizeImageFrame,
  type ImageFrame,
} from '@/modules/media/api'

import {
  createPageDraftAction,
  publishPageAction,
  setPageCoverAction,
  updatePageDraftAction,
  updatePageSettingsAction,
  type SocialPageActionState,
} from '../actions'
import {
  listPageCategories,
  type PageCategoryConfig,
} from '../page-categories'
import { pageHasContactValues } from '../page-contact'
import { pageHref } from '../pages'
import { browserWizardStorage, clearWizardSession } from './persist'
import { PageAvatar } from '../public/PageAvatar'
import { SocialCategoryIcon } from '../public/SocialCategoryIcon'
import {
  PAGE_WIZARD_DESCRIPTION_MAX,
  PAGE_WIZARD_INITIAL,
  PAGE_WIZARD_NAME_MAX,
  pageWizardCategorySchema,
  pageWizardContactSchema,
  pageWizardDraftWriteMode,
  pageWizardNameStepSchema,
  pageWizardPhotosSchema,
  pageWizardReviewSchema,
  type PageWizardValues,
} from './page-step-schemas'
import type {
  WizardLeaveResult,
  WizardPreviewProps,
  WizardStepComponentProps,
  WizardStepDefinition,
} from './types'

export {
  PAGE_WIZARD_DESCRIPTION_MAX,
  PAGE_WIZARD_INITIAL,
  PAGE_WIZARD_NAME_MAX,
  PAGE_WIZARD_STEP_IDS,
  pageWizardCategorySchema,
  pageWizardContactSchema,
  pageWizardDescriptionSchema,
  pageWizardDraftWriteMode,
  pageWizardNameSchema,
  pageWizardNameStepSchema,
  pageWizardPhotosSchema,
  pageWizardReviewSchema,
  isPageWizardStepId,
} from './page-step-schemas'
export type { PageWizardStepId, PageWizardValues } from './page-step-schemas'

type Translate = (key: string) => string

function CategoryStep({
  values,
  setValues,
  categories,
}: WizardStepComponentProps<PageWizardValues> & {
  categories: readonly PageCategoryConfig[]
}) {
  const t = useTranslations('product:social')
  return (
    <div className="sf-social-wizard-step-body">
      <p className="sf-social-wizard-lede">{t('pageWizardCategoryLede')}</p>
      <div className="sf-social-wizard-category-grid" role="list">
        {categories.map((row) => {
          const selected = values.categoryId === row.id
          return (
            <button
              key={row.id}
              type="button"
              role="listitem"
              className={
                selected
                  ? 'sf-social-wizard-category-card sf-social-wizard-category-card--selected'
                  : 'sf-social-wizard-category-card'
              }
              onClick={() => setValues({ categoryId: row.id })}
            >
              <SocialCategoryIcon
                icon={row.icon}
                className="sf-social-wizard-category-icon"
              />
              <span className="sf-social-wizard-category-label">
                {t(row.labelKey)}
              </span>
              <span className="sf-social-wizard-category-subtitle">
                {t(row.subtitleKey)}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function NameStep({
  values,
  setValues,
  status,
}: WizardStepComponentProps<PageWizardValues>) {
  const t = useTranslations('product:social')
  const remaining = PAGE_WIZARD_DESCRIPTION_MAX - values.description.length
  return (
    <div className="sf-social-wizard-step-body">
      <p className="sf-social-wizard-lede">{t('pageWizardNameLede')}</p>
      <label className="settings-field">
        <span>{t('pageWizardNameLabel')}</span>
        <input
          type="text"
          value={values.name}
          maxLength={PAGE_WIZARD_NAME_MAX}
          autoComplete="off"
          onChange={(event) => setValues({ name: event.target.value })}
        />
      </label>
      <label className="settings-field">
        <span>{t('pageWizardDescriptionLabel')}</span>
        <textarea
          value={values.description}
          rows={4}
          maxLength={PAGE_WIZARD_DESCRIPTION_MAX}
          onChange={(event) => setValues({ description: event.target.value })}
        />
      </label>
      <p className="sf-social-wizard-char-count">
        {t('pageWizardDescriptionCount', { count: remaining })}
      </p>
      {status === 'invalid' ? (
        <p className="sf-social-inline-error" role="alert">
          {t('pageWizardNameRequired')}
        </p>
      ) : null}
    </div>
  )
}

function ContactStep({
  values,
  setValues,
  status,
}: WizardStepComponentProps<PageWizardValues>) {
  const t = useTranslations('product:social')
  return (
    <div className="sf-social-wizard-step-body">
      <p className="sf-social-wizard-lede">{t('pageWizardContactLede')}</p>
      <label className="settings-field">
        <span>{t('pageWizardEmailLabel')}</span>
        <input
          type="email"
          value={values.email}
          autoComplete="email"
          onChange={(event) => setValues({ email: event.target.value })}
        />
      </label>
      <label className="settings-field">
        <span>{t('pageWizardTelephoneLabel')}</span>
        <input
          type="tel"
          value={values.telephone}
          autoComplete="tel"
          onChange={(event) => setValues({ telephone: event.target.value })}
        />
      </label>
      <label className="settings-field">
        <span>{t('pageWizardWebsiteLabel')}</span>
        <input
          type="url"
          value={values.website}
          autoComplete="url"
          onChange={(event) => setValues({ website: event.target.value })}
        />
      </label>
      <label className="settings-field">
        <span>{t('pageWizardWhatsappLabel')}</span>
        <input
          type="text"
          value={values.whatsapp}
          autoComplete="off"
          onChange={(event) => setValues({ whatsapp: event.target.value })}
        />
      </label>
      <label className="settings-field">
        <span>{t('pageWizardTiktokLabel')}</span>
        <input
          type="text"
          value={values.tiktok}
          autoComplete="off"
          onChange={(event) => setValues({ tiktok: event.target.value })}
        />
      </label>
      <label className="settings-field">
        <span>{t('pageWizardInstagramLabel')}</span>
        <input
          type="text"
          value={values.instagram}
          autoComplete="off"
          onChange={(event) => setValues({ instagram: event.target.value })}
        />
      </label>
      {status === 'invalid' ? (
        <p className="sf-social-inline-error" role="alert">
          {t('pageWizardContactInvalid')}
        </p>
      ) : null}
    </div>
  )
}

function WizardContactList({ values }: { values: PageWizardValues }) {
  const t = useTranslations('product:social')
  if (!pageHasContactValues(values)) return null
  const rows: Array<{ key: string; label: string; value: string }> = [
    { key: 'email', label: t('pageWizardEmailLabel'), value: values.email.trim() },
    {
      key: 'telephone',
      label: t('pageWizardTelephoneLabel'),
      value: values.telephone.trim(),
    },
    {
      key: 'website',
      label: t('pageWizardWebsiteLabel'),
      value: values.website.trim(),
    },
    {
      key: 'whatsapp',
      label: t('pageWizardWhatsappLabel'),
      value: values.whatsapp.trim(),
    },
    { key: 'tiktok', label: t('pageWizardTiktokLabel'), value: values.tiktok.trim() },
    {
      key: 'instagram',
      label: t('pageWizardInstagramLabel'),
      value: values.instagram.trim(),
    },
  ].filter((row) => row.value)
  return (
    <ul className="sf-social-wizard-contact-list">
      {rows.map((row) => (
        <li key={row.key}>
          <span className="sf-social-wizard-contact-label">{row.label}</span>
          <span>{row.value}</span>
        </li>
      ))}
    </ul>
  )
}

function PhotosStep({
  values,
  setValues,
  draftId,
}: WizardStepComponentProps<PageWizardValues>) {
  const t = useTranslations('product:social')
  const [saveError, setSaveError] = useState<string | null>(null)

  const noteSave = (result: { ok?: boolean; error?: string } | void) => {
    if (!result) return
    if (result.ok) {
      setSaveError(null)
      return
    }
    if (result.error) setSaveError(result.error)
  }

  const bindAvatar = (id: string, frame: ImageFrame) => {
    const next = setValues({
      avatarMediaId: id,
      avatarFrame: id ? frame : values.avatarFrame,
    })
    const pageId = (draftId ?? '').trim()
    if (!pageId) return
    void persistDraftFields(pageId, next, ['avatarMediaId'])
      .then(async (result) => {
        noteSave(result)
        if (!result.ok) return
        noteSave(await persistAvatarFrame(pageId, next))
      })
      .catch(() => {
        setSaveError(t('pageWizardPhotosSaveFailed'))
      })
  }

  const bindCover = (id: string, frame: ImageFrame) => {
    const next = setValues({
      coverMediaId: id,
      coverFrame: id ? frame : values.coverFrame,
    })
    const pageId = (draftId ?? '').trim()
    if (!pageId) return
    void persistDraftFields(pageId, next, ['coverMediaId'])
      .then(async (result) => {
        noteSave(result)
        if (!result.ok) return
        noteSave(await persistCoverFrame(pageId, next))
      })
      .catch(() => {
        setSaveError(t('pageWizardPhotosSaveFailed'))
      })
  }

  return (
    <div className="sf-social-wizard-step-body sf-social-wizard-photos">
      <p className="sf-social-wizard-lede">{t('pageWizardPhotosLede')}</p>
      {!draftId ? (
        <p className="sf-social-inline-error" role="alert">
          {t('pageWizardPhotosNeedDraft')}
        </p>
      ) : null}
      <MemberMediaPicker
        label={t('pageWizardAvatarLabel')}
        value={values.avatarMediaId}
        onChange={(id) => bindAvatar(id, DEFAULT_IMAGE_FRAME)}
        frame={normalizeImageFrame(values.avatarFrame)}
        onFrameChange={(frame: ImageFrame) => {
          const next = setValues({ avatarFrame: frame })
          const pageId = (draftId ?? '').trim()
          if (!pageId) return
          void persistAvatarFrame(pageId, next)
            .then(noteSave)
            .catch(() => setSaveError(t('pageWizardPhotosSaveFailed')))
        }}
        context="social-page-avatar"
        chrome="public"
        shape="circle"
        hint={t('pageWizardAvatarHint')}
        disabled={!draftId}
      />
      <MemberMediaPicker
        label={t('pageWizardCoverLabel')}
        value={values.coverMediaId}
        onChange={(id) => bindCover(id, DEFAULT_IMAGE_FRAME)}
        frame={normalizeImageFrame(values.coverFrame)}
        onFrameChange={(frame: ImageFrame) => {
          const next = setValues({ coverFrame: frame })
          const pageId = (draftId ?? '').trim()
          if (!pageId) return
          void persistCoverFrame(pageId, next)
            .then(noteSave)
            .catch(() => setSaveError(t('pageWizardPhotosSaveFailed')))
        }}
        context="social-page-cover"
        chrome="public"
        shape="wide"
        hint={t('pageWizardCoverHint')}
        disabled={!draftId}
      />
      {saveError ? (
        <p className="sf-social-inline-error" role="alert">
          {saveError}
        </p>
      ) : null}
      <p className="sf-social-wizard-photos-note">{t('pageWizardPhotosOptional')}</p>
    </div>
  )
}

function ReviewStep({
  values,
  draftId,
  locale,
}: WizardStepComponentProps<PageWizardValues> & { locale: string }) {
  const t = useTranslations('product:social')
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const categories = listPageCategories()
  const category = categories.find((row) => row.id === values.categoryId)

  const onPublish = () => {
    if (!draftId) {
      setError(t('pageWizardPublishNeedDraft'))
      return
    }
    if (!values.categoryId.trim()) {
      setError(t('pageWizardCategoryRequired'))
      return
    }
    setError(null)
    startTransition(async () => {
      const saved = await persistDraftFields(draftId, values, [
        'categoryId',
        'name',
        'description',
        'email',
        'telephone',
        'website',
        'whatsapp',
        'tiktok',
        'instagram',
        'avatarMediaId',
        'coverMediaId',
      ])
      if (!saved.ok) {
        setError(saved.error || t('pageWizardPublishFailed'))
        return
      }
      const formData = new FormData()
      formData.set('pageId', draftId)
      const result: SocialPageActionState = await publishPageAction({}, formData)
      if (!result.ok) {
        setError(result.error || t('pageWizardPublishFailed'))
        return
      }
      clearWizardSession(browserWizardStorage(), draftId)
      const slug = (result.slug || draftId).trim()
      const href = withLocalePrefix(pageHref(slug), locale)
      window.location.assign(href)
    })
  }

  return (
    <div className="sf-social-wizard-step-body">
      <p className="sf-social-wizard-lede">{t('pageWizardReviewLede')}</p>
      <div className="sf-social-wizard-review-card">
        <PageAvatar
          mediaId={values.avatarMediaId}
          frame={values.avatarFrame}
          size={88}
        />
        <div className="sf-social-wizard-review-copy">
          <p className="sf-social-wizard-review-name">
            {values.name.trim() || t('pageWizardUntitled')}
          </p>
          {category ? (
            <p className="sf-social-wizard-review-meta">{t(category.labelKey)}</p>
          ) : null}
          {values.description.trim() ? (
            <p className="sf-social-wizard-review-description">
              {values.description.trim()}
            </p>
          ) : (
            <p className="sf-social-wizard-review-description sf-social-wizard-preview-muted">
              {t('pageWizardNoDescription')}
            </p>
          )}
          <WizardContactList values={values} />
        </div>
      </div>
      <div className="sf-social-wizard-actions">
        <button
          type="button"
          className="sf-social-btn sf-social-btn-primary"
          disabled={pending || !draftId}
          onClick={onPublish}
        >
          {pending ? t('pageWizardPublishing') : t('pageWizardCreate')}
        </button>
      </div>
      {error ? (
        <p className="sf-social-inline-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function wizardCoverSrc(mediaId: string): string {
  const id = mediaId.trim()
  return id ? `/api/media/${encodeURIComponent(id)}` : ''
}

function WizardPreviewCover({
  mediaId,
  frame,
}: {
  mediaId: string
  frame: PageWizardValues['coverFrame']
}) {
  const src = wizardCoverSrc(mediaId)
  if (!src) {
    return (
      <div className="sf-social-entity-cover sf-social-entity-cover-empty" aria-hidden="true" />
    )
  }
  return (
    <div className="sf-social-entity-cover">
      <FramedImage
        src={src}
        frame={normalizeImageFrame(frame)}
        shape="wide"
        alt=""
        className="sf-social-entity-cover-frame"
      />
    </div>
  )
}

export function PageWizardPreview({
  values,
  presentation = 'desktop',
  onExpandPreview,
  onClosePreview,
}: WizardPreviewProps<PageWizardValues>) {
  const t = useTranslations('product:social')
  const categories = listPageCategories()
  const category = categories.find((row) => row.id === values.categoryId)
  const name = values.name.trim()
  const description = values.description.trim()
  const nameText = name || t('pageWizardUntitled')
  const descriptionText = description || t('pageWizardNoDescription')
  const categoryText = category ? t(category.labelKey) : t('pageWizardNoCategory')
  const peek = presentation === 'peek'

  return (
    <aside
      className={`sf-social-wizard-preview sf-social-wizard-preview--${presentation}`}
      aria-label={t('pageWizardPreviewAria')}
      role={presentation === 'expanded' ? 'dialog' : undefined}
      aria-modal={presentation === 'expanded' ? true : undefined}
    >
      {presentation === 'expanded' ? (
        <button
          type="button"
          className="sf-social-btn sf-social-btn-ghost sf-social-wizard-preview-close"
          onClick={onClosePreview}
        >
          {t('pageWizardPreviewClose')}
        </button>
      ) : null}
      {peek ? null : (
        <p className="sf-social-wizard-preview-title">{t('pageWizardPreviewTitle')}</p>
      )}
      {peek ? (
        <div className="sf-social-wizard-preview-peek-body">
          <div className="sf-social-wizard-preview-peek-cover">
            <WizardPreviewCover mediaId={values.coverMediaId} frame={values.coverFrame} />
          </div>
          <PageAvatar
            mediaId={values.avatarMediaId}
            frame={values.avatarFrame}
            size={40}
            className="sf-social-wizard-preview-peek-avatar"
          />
          <div className="sf-social-wizard-preview-peek-copy">
            <p
              className={
                name
                  ? 'sf-social-wizard-preview-peek-name'
                  : 'sf-social-wizard-preview-peek-name sf-social-wizard-preview-muted'
              }
            >
              {nameText}
            </p>
            <p
              className={
                description
                  ? 'sf-social-wizard-preview-peek-description'
                  : 'sf-social-wizard-preview-peek-description sf-social-wizard-preview-muted'
              }
            >
              {descriptionText}
            </p>
          </div>
          <button
            type="button"
            className="sf-social-btn sf-social-wizard-preview-open"
            onClick={onExpandPreview}
          >
            {t('pageWizardPreviewOpen')}
          </button>
        </div>
      ) : (
        <>
          <header className="sf-social-entity-header sf-social-page-header sf-social-wizard-preview-header">
            <div className="sf-social-page-header-cover">
              <WizardPreviewCover mediaId={values.coverMediaId} frame={values.coverFrame} />
              <div className="sf-social-page-header-identity">
                <PageAvatar
                  mediaId={values.avatarMediaId}
                  frame={values.avatarFrame}
                  size={88}
                  className="sf-social-page-header-avatar"
                  alt=""
                />
                <div className="sf-social-entity-header-body">
                  <h2
                    className={
                      name
                        ? 'sf-social-entity-title'
                        : 'sf-social-entity-title sf-social-wizard-preview-muted'
                    }
                  >
                    {nameText}
                  </h2>
                  <p className="sf-social-entity-meta sf-social-wizard-preview-muted">
                    {categoryText}
                  </p>
                </div>
              </div>
            </div>
          </header>
          <p
            className={
              description
                ? 'sf-social-wizard-preview-description'
                : 'sf-social-wizard-preview-description sf-social-wizard-preview-muted'
            }
          >
            {descriptionText}
          </p>
          <WizardContactList values={values} />
        </>
      )}
    </aside>
  )
}

async function persistDraftFields(
  draftId: string,
  values: PageWizardValues,
  fields: Array<
    | 'categoryId'
    | 'name'
    | 'description'
    | 'email'
    | 'telephone'
    | 'website'
    | 'whatsapp'
    | 'tiktok'
    | 'instagram'
    | 'avatarMediaId'
    | 'coverMediaId'
  >,
): Promise<SocialPageActionState> {
  const formData = new FormData()
  formData.set('pageId', draftId)
  if (fields.includes('categoryId')) {
    formData.set('categoryId', values.categoryId)
  }
  if (fields.includes('name')) {
    formData.set('name', values.name)
  }
  if (fields.includes('description')) {
    formData.set('description', values.description)
  }
  if (fields.includes('email')) {
    formData.set('email', values.email)
  }
  if (fields.includes('telephone')) {
    formData.set('telephone', values.telephone)
  }
  if (fields.includes('website')) {
    formData.set('website', values.website)
  }
  if (fields.includes('whatsapp')) {
    formData.set('whatsapp', values.whatsapp)
  }
  if (fields.includes('tiktok')) {
    formData.set('tiktok', values.tiktok)
  }
  if (fields.includes('instagram')) {
    formData.set('instagram', values.instagram)
  }
  if (fields.includes('avatarMediaId')) {
    formData.set('avatarMediaId', values.avatarMediaId)
  }
  if (fields.includes('coverMediaId')) {
    formData.set('coverMediaId', values.coverMediaId)
  }
  return updatePageDraftAction({}, formData)
}

async function persistAvatarFrame(
  draftId: string,
  values: PageWizardValues,
): Promise<SocialPageActionState> {
  const formData = new FormData()
  formData.set('pageId', draftId)
  formData.set('avatarMediaId', values.avatarMediaId)
  formData.set(
    'avatarFrameJson',
    JSON.stringify(normalizeImageFrame(values.avatarFrame)),
  )
  return updatePageSettingsAction({}, formData)
}

async function persistCoverFrame(
  draftId: string,
  values: PageWizardValues,
): Promise<SocialPageActionState> {
  const formData = new FormData()
  formData.set('pageId', draftId)
  formData.set('coverMediaId', values.coverMediaId)
  formData.set('coverFrameJson', JSON.stringify(normalizeImageFrame(values.coverFrame)))
  return setPageCoverAction({}, formData)
}

export type CreatePageWizardStepsOptions = {
  t: Translate
  categories?: readonly PageCategoryConfig[]
  locale: string
}

/** Real page-create slides for slice 5. */
export function createPageWizardSteps(
  opts: CreatePageWizardStepsOptions,
): WizardStepDefinition<PageWizardValues>[] {
  const { t, locale } = opts
  const categories = opts.categories ?? listPageCategories()

  return [
    {
      id: 'category',
      title: t('pageWizardStepCategory'),
      schema: pageWizardCategorySchema,
      autoAdvance: true,
      component: (props) => <CategoryStep {...props} categories={categories} />,
      onLeave: async ({ values, draftId }): Promise<WizardLeaveResult | void> => {
        const id = (draftId ?? '').trim()
        if (!id) return
        await persistDraftFields(id, values, ['categoryId'])
      },
    },
    {
      id: 'name',
      title: t('pageWizardStepName'),
      schema: pageWizardNameStepSchema,
      component: NameStep,
      onLeave: async ({ values, draftId }): Promise<WizardLeaveResult | void> => {
        const mode = pageWizardDraftWriteMode(draftId)
        if (mode === 'update') {
          const id = (draftId ?? '').trim()
          const updated = await persistDraftFields(id, values, [
            'categoryId',
            'name',
            'description',
          ])
          if (!updated.ok) {
            throw new Error(updated.error || 'Could not update the draft.')
          }
          return { draftId: id }
        }
        const formData = new FormData()
        formData.set('name', values.name)
        formData.set('categoryId', values.categoryId)
        formData.set('description', values.description)
        if (values.avatarMediaId) {
          formData.set('avatarMediaId', values.avatarMediaId)
        }
        if (values.coverMediaId) {
          formData.set('coverMediaId', values.coverMediaId)
        }
        const result = await createPageDraftAction({}, formData)
        if (!result.ok || !result.pageId) {
          throw new Error(result.error || 'Could not create the draft.')
        }
        return { draftId: result.pageId }
      },
    },
    {
      id: 'contact',
      title: t('pageWizardStepContact'),
      schema: pageWizardContactSchema,
      component: ContactStep,
      onLeave: async ({ values, draftId }) => {
        const id = (draftId ?? '').trim()
        if (!id) return
        const saved = await persistDraftFields(id, values, [
          'email',
          'telephone',
          'website',
          'whatsapp',
          'tiktok',
          'instagram',
        ])
        if (!saved.ok) {
          throw new Error(saved.error || t('pageWizardContactSaveFailed'))
        }
      },
    },
    {
      id: 'photos',
      title: t('pageWizardStepPhotos'),
      schema: pageWizardPhotosSchema,
      optional: true,
      component: PhotosStep,
      onLeave: async ({ values, draftId }) => {
        const id = (draftId ?? '').trim()
        if (!id) return
        const saved = await persistDraftFields(id, values, [
          'avatarMediaId',
          'coverMediaId',
        ])
        if (!saved.ok) {
          throw new Error(saved.error || t('pageWizardPhotosSaveFailed'))
        }
        try {
          await persistAvatarFrame(id, values)
          await persistCoverFrame(id, values)
        } catch {
          // A failed crop write must not block leaving. The media ids are saved.
        }
      },
    },
    {
      id: 'review',
      title: t('pageWizardStepReview'),
      schema: pageWizardReviewSchema,
      component: (props) => <ReviewStep {...props} locale={locale} />,
    },
  ]
}

export { PAGE_WIZARD_INITIAL as pageWizardInitialValues }
