'use client'

import React, { useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'

import { withLocalePrefix } from '@/core/i18n/path'

import { WizardShell } from '../wizard/WizardShell'
import { CreatorScreen } from './CreatorScreen'
import {
  PAGE_WIZARD_INITIAL,
  PageWizardPreview,
  createPageWizardSteps,
  type PageWizardValues,
} from '../wizard/page-steps'

export function PageWizardClient({
  locale,
  stepId,
  draftId = null,
  initialValues,
}: {
  locale: string
  stepId: string
  draftId?: string | null
  initialValues?: Partial<PageWizardValues>
}) {
  const t = useTranslations('product:social')
  const router = useRouter()
  const steps = useMemo(
    () =>
      createPageWizardSteps({
        locale,
        t: (key) => t(key),
      }),
    [locale, t],
  )

  return (
    <CreatorScreen
      open
      title={t('pageWizardNewTitle')}
      closeLabel={t('close')}
      onClose={() => router.push(withLocalePrefix('/feed/pages', locale))}
    >
      <WizardShell
        key={draftId ? `draft:${draftId}` : 'new'}
        steps={steps}
        stepId={stepId}
        draftId={draftId}
        locale={locale}
        initialValues={{ ...PAGE_WIZARD_INITIAL, ...(initialValues ?? {}) }}
        Preview={PageWizardPreview}
        labels={{
          back: t('pageWizardBack'),
          next: t('pageWizardNext'),
          skip: t('pageWizardSkip'),
          progress: t('pageWizardProgress'),
        }}
      />
    </CreatorScreen>
  )
}
