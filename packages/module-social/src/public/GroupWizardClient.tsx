'use client'

import React, { useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import { withLocalePrefix } from '@/core/i18n/path'

import type { GroupCategoryRecord } from '../groups'
import { WizardShell } from '../wizard/WizardShell'
import { CreatorScreen } from './CreatorScreen'
import {
  GroupWizardPreview,
  createGroupWizardSteps,
  groupWizardInitialValues,
  type GroupWizardValues,
} from '../wizard/group-steps'

export function GroupWizardClient({
  locale,
  stepId,
  draftId = null,
  initialValues,
  categories,
  defaultVisibility = 'open',
}: {
  locale: string
  stepId: string
  draftId?: string | null
  initialValues?: Partial<GroupWizardValues>
  categories: GroupCategoryRecord[]
  defaultVisibility?: string
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const seeded = useMemo(
    () => ({
      ...groupWizardInitialValues(defaultVisibility),
      ...(initialValues ?? {}),
    }),
    [defaultVisibility, initialValues],
  )

  const buildSteps = useMemo(() => {
    return (values: GroupWizardValues) => {
      const category = categories.find((row) => row.id === values.categoryId)
      return createGroupWizardSteps({
        locale,
        categories,
        defaultVisibility,
        categoryKind: category?.kind ?? null,
        t: (key) => t(key),
      })
    }
  }, [categories, defaultVisibility, locale, t])

  const steps = useMemo(
    () => buildSteps(seeded as GroupWizardValues),
    [buildSteps, seeded],
  )

  return (
    <CreatorScreen
      open
      title={t('groupWizardNewTitle')}
      closeLabel={t('close')}
      onClose={() => router.push(withLocalePrefix('/feed/groups', locale))}
    >
      <WizardShell
        key={draftId ? `draft:${draftId}` : 'new'}
        kind="group"
        steps={steps}
        buildSteps={buildSteps}
        stepId={stepId}
        draftId={draftId}
        locale={locale}
        initialValues={seeded}
        Preview={GroupWizardPreview}
        labels={{
          back: t('groupWizardBack'),
          next: t('groupWizardNext'),
          skip: t('groupWizardSkip'),
          progress: t('groupWizardProgress'),
        }}
      />
    </CreatorScreen>
  )
}
