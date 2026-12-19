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
  activateGroupAction,
  createGroupDraftAction,
  saveGroupDraftAction,
  saveGroupWizardRanksAction,
  seedGroupRanksAction,
  setGroupCoverAction,
  updateGroupDraftAction,
  type SocialGroupActionState,
} from '../actions'
import {
  groupCategoryMayActivate,
  groupHref,
  type GroupCategoryKind,
  type GroupCategoryRecord,
  type GroupVisibility,
} from '../groups'
import type { GroupRankRecord } from '../group-tools'
import { browserWizardStorage, clearWizardSession } from './persist'
import {
  GROUP_WIZARD_DESCRIPTION_MAX,
  GROUP_WIZARD_INITIAL,
  GROUP_WIZARD_NAME_MAX,
  groupWizardCategorySchema,
  groupWizardCoverSchema,
  groupWizardDraftWriteMode,
  groupWizardNameStepSchema,
  groupWizardRanksSchema,
  groupWizardReviewSchema,
  groupWizardVisibilitySchema,
  type GroupWizardRankDraft,
  type GroupWizardValues,
} from './group-step-schemas'
import type {
  WizardLeaveResult,
  WizardPreviewProps,
  WizardStepComponentProps,
  WizardStepDefinition,
} from './types'

export {
  GROUP_WIZARD_DESCRIPTION_MAX,
  GROUP_WIZARD_INITIAL,
  GROUP_WIZARD_NAME_MAX,
  GROUP_WIZARD_STEP_IDS,
  groupWizardCategorySchema,
  groupWizardCoverSchema,
  groupWizardDraftWriteMode,
  groupWizardNameSchema,
  groupWizardNameStepSchema,
  groupWizardReviewSchema,
  groupWizardVisibilitySchema,
  isGroupWizardStepId,
} from './group-step-schemas'
export type { GroupWizardStepId, GroupWizardValues } from './group-step-schemas'

type Translate = (key: string) => string

function CategoryStep({
  values,
  setValues,
  categories,
}: WizardStepComponentProps<GroupWizardValues> & {
  categories: readonly GroupCategoryRecord[]
}) {
  const t = useTranslations('product:social')
  return (
    <div className="sf-social-wizard-step-body">
      <p className="sf-social-wizard-lede">{t('groupWizardCategoryLede')}</p>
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
              <span className="sf-social-wizard-category-label">{row.name}</span>
              <span className="sf-social-wizard-category-subtitle">
                {t(`groupWizardKind_${row.kind}`)}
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
}: WizardStepComponentProps<GroupWizardValues>) {
  const t = useTranslations('product:social')
  const remaining = GROUP_WIZARD_DESCRIPTION_MAX - values.description.length
  return (
    <div className="sf-social-wizard-step-body">
      <p className="sf-social-wizard-lede">{t('groupWizardNameLede')}</p>
      <label className="settings-field">
        <span>{t('groupWizardNameLabel')}</span>
        <input
          type="text"
          value={values.name}
          maxLength={GROUP_WIZARD_NAME_MAX}
          autoComplete="off"
          onChange={(event) => setValues({ name: event.target.value })}
        />
      </label>
      <label className="settings-field">
        <span>{t('groupWizardDescriptionLabel')}</span>
        <textarea
          value={values.description}
          rows={4}
          maxLength={GROUP_WIZARD_DESCRIPTION_MAX}
          onChange={(event) => setValues({ description: event.target.value })}
        />
      </label>
      <p className="sf-social-wizard-char-count">
        {t('groupWizardDescriptionCount', { count: remaining })}
      </p>
      {status === 'invalid' ? (
        <p className="sf-social-inline-error" role="alert">
          {t('groupWizardNameRequired')}
        </p>
      ) : null}
    </div>
  )
}

function CoverStep({
  values,
  setValues,
  draftId,
}: WizardStepComponentProps<GroupWizardValues>) {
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

  const bindCover = (id: string, frame: ImageFrame) => {
    const next = setValues({
      coverMediaId: id,
      coverFrame: id ? frame : values.coverFrame,
    })
    const groupId = (draftId ?? '').trim()
    if (!groupId) return
    void persistCover(groupId, next)
      .then(noteSave)
      .catch(() => {
        setSaveError(t('groupWizardCoverSaveFailed'))
      })
  }

  return (
    <div className="sf-social-wizard-step-body sf-social-wizard-photos">
      <p className="sf-social-wizard-lede">{t('groupWizardCoverLede')}</p>
      {!draftId ? (
        <p className="sf-social-inline-error" role="alert">
          {t('groupWizardCoverNeedDraft')}
        </p>
      ) : null}
      <MemberMediaPicker
        label={t('groupWizardCoverLabel')}
        value={values.coverMediaId}
        onChange={(id) => bindCover(id, DEFAULT_IMAGE_FRAME)}
        frame={normalizeImageFrame(values.coverFrame)}
        onFrameChange={(frame: ImageFrame) => {
          const next = setValues({ coverFrame: frame })
          const groupId = (draftId ?? '').trim()
          if (!groupId) return
          void persistCover(groupId, next)
            .then(noteSave)
            .catch(() => setSaveError(t('groupWizardCoverSaveFailed')))
        }}
        context="social-group-cover"
        chrome="public"
        shape="wide"
        hint={t('groupWizardCoverHint')}
        disabled={!draftId}
      />
      {saveError ? (
        <p className="sf-social-inline-error" role="alert">
          {saveError}
        </p>
      ) : null}
      <p className="sf-social-wizard-photos-note">{t('groupWizardCoverOptional')}</p>
    </div>
  )
}

function VisibilityStep({
  values,
  setValues,
  status,
}: WizardStepComponentProps<GroupWizardValues>) {
  const t = useTranslations('product:social')
  const options: Array<{ id: GroupVisibility; label: string }> = [
    { id: 'open', label: t('groupVisibilityOpen') },
    { id: 'closed', label: t('groupVisibilityClosed') },
    { id: 'invite', label: t('groupVisibilityInvite') },
  ]
  return (
    <div className="sf-social-wizard-step-body">
      <p className="sf-social-wizard-lede">{t('groupWizardVisibilityLede')}</p>
      <div className="sf-social-wizard-category-grid" role="list">
        {options.map((row) => {
          const selected = values.visibility === row.id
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
              onClick={() => setValues({ visibility: row.id })}
            >
              <span className="sf-social-wizard-category-label">{row.label}</span>
            </button>
          )
        })}
      </div>
      {status === 'invalid' ? (
        <p className="sf-social-inline-error" role="alert">
          {t('groupWizardVisibilityRequired')}
        </p>
      ) : null}
    </div>
  )
}

function rankDraftFromRecord(rank: GroupRankRecord): GroupWizardRankDraft {
  return {
    id: rank.id,
    name: rank.name,
    seedId: rank.seedId,
    canSetRank: rank.canSetRank,
    assignableRankIds: rank.assignableRankIds,
    canRecruit: rank.canRecruit,
    canRemoveMember: rank.canRemoveMember,
    canAnnounce: rank.canAnnounce,
    canSetSticky: rank.canSetSticky,
    canModerateGroup: rank.canModerateGroup,
    canCreateAlbums: rank.canCreateAlbums,
    canManageDocuments: rank.canManageDocuments,
    canManageCalendar: rank.canManageCalendar,
  }
}

const RANK_FLAG_KEYS = [
  ['canSetRank', 'groupWizardRankFlagSetRank'],
  ['canRecruit', 'groupWizardRankFlagRecruit'],
  ['canRemoveMember', 'groupWizardRankFlagRemove'],
  ['canAnnounce', 'groupWizardRankFlagAnnounce'],
  ['canSetSticky', 'groupWizardRankFlagSticky'],
  ['canModerateGroup', 'groupWizardRankFlagModerate'],
  ['canCreateAlbums', 'groupWizardRankFlagAlbums'],
  ['canManageDocuments', 'groupWizardRankFlagAssets'],
  ['canManageCalendar', 'groupWizardRankFlagCalendar'],
] as const

function RankStep({
  values,
  setValues,
  draftId,
}: WizardStepComponentProps<GroupWizardValues>) {
  const t = useTranslations('product:social')
  const [error, setError] = useState<string | null>(null)

  React.useEffect(() => {
    const id = (draftId ?? '').trim()
    if (!id) return
    let cancelled = false
    void seedGroupRanksAction(id).then((result) => {
      if (cancelled) return
      if (!result.ok) {
        setError(result.error || t('groupWizardRanksSeedFailed'))
        return
      }
      const ranks = Array.isArray(result.ranks)
        ? (result.ranks as GroupRankRecord[]).map(rankDraftFromRecord)
        : []
      if (ranks.length > 0) setValues({ ranks })
    })
    return () => {
      cancelled = true
    }
  }, [draftId, setValues, t])

  const ranks = values.ranks ?? []

  return (
    <div className="sf-social-wizard-step-body">
      <p className="sf-social-wizard-lede">{t('groupWizardRanksLede')}</p>
      <p className="layout-muted">{t('groupWizardRanksFounderHint')}</p>
      {ranks.map((rank, index) => (
        <fieldset key={rank.id} className="sf-social-wizard-rank-card">
          <label className="settings-field">
            <span>{t('groupWizardRankNameLabel')}</span>
            <input
              type="text"
              maxLength={80}
              value={rank.name}
              onChange={(event) => {
                const next = ranks.map((row, i) =>
                  i === index ? { ...row, name: event.target.value } : row,
                )
                setValues({ ranks: next })
              }}
            />
          </label>
          {RANK_FLAG_KEYS.map(([key, labelKey]) => (
            <label key={key} className="settings-field settings-flag">
              <span>{t(labelKey)}</span>
              <input
                type="checkbox"
                checked={Boolean(rank[key])}
                onChange={(event) => {
                  const next = ranks.map((row, i) =>
                    i === index ? { ...row, [key]: event.target.checked } : row,
                  )
                  setValues({ ranks: next })
                }}
              />
            </label>
          ))}
        </fieldset>
      ))}
      {error ? (
        <p className="sf-social-inline-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

function ReviewStep({
  values,
  draftId,
  locale,
  categories,
}: WizardStepComponentProps<GroupWizardValues> & {
  locale: string
  categories: readonly GroupCategoryRecord[]
}) {
  const t = useTranslations('product:social')
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const category = categories.find((row) => row.id === values.categoryId)
  const mayActivate = groupCategoryMayActivate(category?.kind)

  const onFinish = () => {
    if (!draftId) {
      setError(t('groupWizardFinishNeedDraft'))
      return
    }
    if (!values.categoryId.trim()) {
      setError(t('groupWizardCategoryRequired'))
      return
    }
    setError(null)
    startTransition(async () => {
      const saved = await persistDraftFields(draftId, values, [
        'categoryId',
        'name',
        'description',
        'coverMediaId',
        'visibility',
      ])
      if (!saved.ok) {
        setError(saved.error || t('groupWizardFinishFailed'))
        return
      }
      const formData = new FormData()
      formData.set('groupId', draftId)
      if (mayActivate) {
        const result: SocialGroupActionState = await activateGroupAction(
          {},
          formData,
        )
        if (!result.ok) {
          setError(result.error || t('groupWizardFinishFailed'))
          return
        }
        clearWizardSession(browserWizardStorage(), draftId, 'group')
        const slug = (result.slug || draftId).trim()
        window.location.assign(withLocalePrefix(groupHref(slug), locale))
        return
      }
      const savedDraft: SocialGroupActionState = await saveGroupDraftAction(
        {},
        formData,
      )
      if (!savedDraft.ok) {
        setError(savedDraft.error || t('groupWizardFinishFailed'))
        return
      }
      clearWizardSession(browserWizardStorage(), draftId, 'group')
      window.location.assign(withLocalePrefix('/feed/groups', locale))
    })
  }

  return (
    <div className="sf-social-wizard-step-body">
      <p className="sf-social-wizard-lede">
        {t('groupWizardReviewLede')}
      </p>
      <div className="sf-social-wizard-review-card">
        <div className="sf-social-wizard-review-copy">
          <p className="sf-social-wizard-review-name">
            {values.name.trim() || t('groupCreatorUntitled')}
          </p>
          {category ? (
            <p className="sf-social-wizard-review-meta">{category.name}</p>
          ) : null}
          {values.description.trim() ? (
            <p className="sf-social-wizard-review-description">
              {values.description.trim()}
            </p>
          ) : (
            <p className="sf-social-wizard-review-description sf-social-wizard-preview-muted">
              {t('groupWizardNoDescription')}
            </p>
          )}
        </div>
      </div>
      <div className="sf-social-wizard-actions">
        <button
          type="button"
          className="sf-social-btn sf-social-btn-primary"
          disabled={pending || !draftId}
          onClick={onFinish}
        >
          {pending
            ? t('groupWizardFinishing')
            : mayActivate
              ? t('groupWizardCreate')
              : t('groupWizardSaveDraft')}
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
  frame: GroupWizardValues['coverFrame']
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

export function GroupWizardPreview({
  values,
  presentation = 'desktop',
  onExpandPreview,
  onClosePreview,
}: WizardPreviewProps<GroupWizardValues>) {
  const t = useTranslations('product:social')
  const name = values.name.trim()
  const description = values.description.trim()
  const nameText = name || t('groupCreatorUntitled')
  const descriptionText = description || t('groupWizardNoDescription')
  const peek = presentation === 'peek'

  return (
    <aside
      className={`sf-social-wizard-preview sf-social-wizard-preview--${presentation}`}
      aria-label={t('groupWizardPreviewAria')}
      role={presentation === 'expanded' ? 'dialog' : undefined}
      aria-modal={presentation === 'expanded' ? true : undefined}
    >
      {presentation === 'expanded' ? (
        <button
          type="button"
          className="sf-social-btn sf-social-btn-ghost sf-social-wizard-preview-close"
          onClick={onClosePreview}
        >
          {t('groupWizardPreviewClose')}
        </button>
      ) : null}
      {peek ? null : (
        <p className="sf-social-wizard-preview-title">{t('groupWizardPreviewTitle')}</p>
      )}
      {peek ? (
        <div className="sf-social-wizard-preview-peek-body">
          <div className="sf-social-wizard-preview-peek-cover">
            <WizardPreviewCover mediaId={values.coverMediaId} frame={values.coverFrame} />
          </div>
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
            {t('groupWizardPreviewOpen')}
          </button>
        </div>
      ) : (
        <>
          <header className="sf-social-entity-header sf-social-wizard-preview-header">
            <div className="sf-social-page-header-cover">
              <WizardPreviewCover mediaId={values.coverMediaId} frame={values.coverFrame} />
              <div className="sf-social-page-header-identity">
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
        </>
      )}
    </aside>
  )
}

async function persistDraftFields(
  draftId: string,
  values: GroupWizardValues,
  fields: Array<
    'categoryId' | 'name' | 'description' | 'coverMediaId' | 'visibility'
  >,
): Promise<SocialGroupActionState> {
  const formData = new FormData()
  formData.set('groupId', draftId)
  if (fields.includes('categoryId')) {
    formData.set('categoryId', values.categoryId)
  }
  if (fields.includes('name')) {
    formData.set('name', values.name)
  }
  if (fields.includes('description')) {
    formData.set('description', values.description)
  }
  if (fields.includes('coverMediaId')) {
    formData.set('coverMediaId', values.coverMediaId)
  }
  if (fields.includes('visibility')) {
    formData.set('visibility', values.visibility)
  }
  return updateGroupDraftAction({}, formData)
}

async function persistCover(
  draftId: string,
  values: GroupWizardValues,
): Promise<SocialGroupActionState> {
  const formData = new FormData()
  formData.set('groupId', draftId)
  formData.set('coverMediaId', values.coverMediaId)
  formData.set('coverFrameJson', JSON.stringify(normalizeImageFrame(values.coverFrame)))
  const cover = await setGroupCoverAction({}, formData)
  if (!cover.ok) return { error: cover.error }
  return persistDraftFields(draftId, values, ['coverMediaId'])
}

export type CreateGroupWizardStepsOptions = {
  t: Translate
  categories: readonly GroupCategoryRecord[]
  locale: string
  defaultVisibility?: string
  categoryKind?: GroupCategoryKind | string | null
}

/**
 * Group-create slides. The list is built from the chosen category.
 * General skips ranks. Team and association seed ranks, then Create activates.
 */
export function createGroupWizardSteps(
  opts: CreateGroupWizardStepsOptions,
): WizardStepDefinition<GroupWizardValues>[] {
  const { t, locale, categories, categoryKind } = opts
  const includeRanks = categoryKind === 'team' || categoryKind === 'association'

  const steps: WizardStepDefinition<GroupWizardValues>[] = [
    {
      id: 'category',
      title: t('groupWizardStepCategory'),
      schema: groupWizardCategorySchema,
      autoAdvance: true,
      component: (props) => <CategoryStep {...props} categories={categories} />,
      onLeave: async ({ values, draftId }): Promise<WizardLeaveResult | void> => {
        const id = (draftId ?? '').trim()
        if (!id) return
        const updated = await persistDraftFields(id, values, ['categoryId'])
        if (!updated.ok) {
          throw new Error(updated.error || 'Could not update the draft.')
        }
      },
    },
    {
      id: 'name',
      title: t('groupWizardStepName'),
      schema: groupWizardNameStepSchema,
      component: NameStep,
      onLeave: async ({ values, draftId }): Promise<WizardLeaveResult | void> => {
        const mode = groupWizardDraftWriteMode(draftId)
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
        if (values.visibility) {
          formData.set('visibility', values.visibility)
        }
        if (values.coverMediaId) {
          formData.set('coverMediaId', values.coverMediaId)
        }
        const result = await createGroupDraftAction({}, formData)
        if (!result.ok || !result.groupId) {
          throw new Error(result.error || 'Could not create the draft.')
        }
        return { draftId: result.groupId }
      },
    },
    {
      id: 'cover',
      title: t('groupWizardStepCover'),
      schema: groupWizardCoverSchema,
      optional: true,
      component: CoverStep,
      onLeave: async ({ values, draftId }) => {
        const id = (draftId ?? '').trim()
        if (!id) return
        const saved = await persistCover(id, values)
        if (!saved.ok) {
          throw new Error(saved.error || t('groupWizardCoverSaveFailed'))
        }
      },
    },
    {
      id: 'visibility',
      title: t('groupWizardStepVisibility'),
      schema: groupWizardVisibilitySchema,
      component: VisibilityStep,
      onLeave: async ({ values, draftId }) => {
        const id = (draftId ?? '').trim()
        if (!id) return
        const saved = await persistDraftFields(id, values, ['visibility'])
        if (!saved.ok) {
          throw new Error(saved.error || t('groupWizardVisibilitySaveFailed'))
        }
      },
    },
  ]

  if (includeRanks) {
    steps.push({
      id: 'ranks',
      title: t('groupWizardStepRanks'),
      schema: groupWizardRanksSchema,
      component: RankStep,
      onLeave: async ({ values, draftId }) => {
        const id = (draftId ?? '').trim()
        if (!id) return
        const seeded = await seedGroupRanksAction(id)
        if (!seeded.ok) {
          throw new Error(seeded.error || t('groupWizardRanksSeedFailed'))
        }
        const ranks =
          values.ranks.length > 0
            ? values.ranks
            : Array.isArray(seeded.ranks)
              ? (seeded.ranks as GroupRankRecord[]).map(rankDraftFromRecord)
              : []
        const saved = await saveGroupWizardRanksAction(id, ranks)
        if (!saved.ok) {
          throw new Error(saved.error || t('groupWizardRanksSaveFailed'))
        }
      },
    })
  }

  steps.push({
    id: 'review',
    title: t('groupWizardStepReview'),
    schema: groupWizardReviewSchema,
    component: (props) => (
      <ReviewStep {...props} locale={locale} categories={categories} />
    ),
  })

  return steps
}

export function groupWizardInitialValues(
  defaultVisibility = 'open',
): GroupWizardValues {
  return {
    ...GROUP_WIZARD_INITIAL,
    visibility: defaultVisibility.trim() || 'open',
  }
}

export { GROUP_WIZARD_INITIAL as groupWizardBlankValues }
