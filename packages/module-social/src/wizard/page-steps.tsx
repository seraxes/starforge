'use client'

import React, { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import { withLocalePrefix } from '@/core/i18n/path'
import {
  DEFAULT_IMAGE_FRAME,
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
import { pageHref } from '../pages'
import { PageAvatar } from '../public/PageAvatar'
import { SocialCategoryIcon } from '../public/SocialCategoryIcon'
import {
  PAGE_WIZARD_DESCRIPTION_MAX,
  PAGE_WIZARD_INITIAL,
  PAGE_WIZARD_NAME_MAX,
  pageWizardCategorySchema,
  pageWizardDescriptionSchema,
  pageWizardDraftWriteMode,
  pageWizardNameSchema,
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
  pageWizardDescriptionSchema,
  pageWizardDraftWriteMode,
  pageWizardNameSchema,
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
      {status === 'invalid' ? (
        <p className="sf-social-inline-error" role="alert">
          {t('pageWizardNameRequired')}
        </p>
      ) : null}
    </div>
  )
}

function DescriptionStep({
  values,
  setValues,
}: WizardStepComponentProps<PageWizardValues>) {
  const t = useTranslations('product:social')
  const remaining = PAGE_WIZARD_DESCRIPTION_MAX - values.description.length
  return (
    <div className="sf-social-wizard-step-body">
      <p className="sf-social-wizard-lede">{t('pageWizardDescriptionLede')}</p>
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
    </div>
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
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const categories = listPageCategories()
  const category = categories.find((row) => row.id === values.categoryId)

  const onPublish = () => {
    if (!draftId) {
      setError(t('pageWizardPublishNeedDraft'))
      return
    }
    setError(null)
    startTransition(async () => {
      const formData = new FormData()
      formData.set('pageId', draftId)
      const result: SocialPageActionState = await publishPageAction({}, formData)
      if (!result.ok) {
        setError(result.error || t('pageWizardPublishFailed'))
        return
      }
      const slug = (result.slug || draftId).trim()
      router.push(withLocalePrefix(pageHref(slug), locale))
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

export function PageWizardPreview({
  values,
}: WizardPreviewProps<PageWizardValues>) {
  const t = useTranslations('product:social')
  const categories = listPageCategories()
  const category = categories.find((row) => row.id === values.categoryId)
  return (
    <aside className="sf-social-wizard-preview" aria-label={t('pageWizardPreviewAria')}>
      <p className="sf-social-wizard-preview-title">{t('pageWizardPreviewTitle')}</p>
      <div className="sf-social-wizard-preview-avatar-row">
        <PageAvatar
          mediaId={values.avatarMediaId}
          frame={values.avatarFrame}
          size={56}
        />
        <div>
          <p className="sf-social-wizard-preview-line">
            <strong>{values.name.trim() || t('pageWizardUntitled')}</strong>
          </p>
          <p className="sf-social-wizard-preview-line sf-social-wizard-preview-muted">
            {category ? t(category.labelKey) : t('pageWizardNoCategory')}
          </p>
        </div>
      </div>
      <p className="sf-social-wizard-preview-line sf-social-wizard-preview-muted">
        {values.description.trim() || t('pageWizardNoDescription')}
      </p>
    </aside>
  )
}

async function persistDraftFields(
  draftId: string,
  values: PageWizardValues,
  fields: Array<'categoryId' | 'name' | 'description' | 'avatarMediaId' | 'coverMediaId'>,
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
      schema: pageWizardNameSchema,
      component: NameStep,
      onLeave: async ({ values, draftId }): Promise<WizardLeaveResult | void> => {
        const mode = pageWizardDraftWriteMode(draftId)
        if (mode === 'update') {
          const id = (draftId ?? '').trim()
          const updated = await persistDraftFields(id, values, ['categoryId', 'name'])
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
      id: 'description',
      title: t('pageWizardStepDescription'),
      schema: pageWizardDescriptionSchema,
      optional: true,
      component: DescriptionStep,
      onLeave: async ({ values, draftId }) => {
        const id = (draftId ?? '').trim()
        if (!id) return
        await persistDraftFields(id, values, ['description'])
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
