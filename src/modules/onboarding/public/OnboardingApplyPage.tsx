import type { Metadata } from 'next'
import { setRequestLocale } from 'next-intl/server'
import { notFound, redirect } from 'next/navigation'
import React from 'react'

import { getAppSession } from '@/core/auth/session'
import { requireContentLocale } from '@/core/content/pages'
import { isValidLocaleCode } from '@/core/i18n'
import { MODULE_IDS, getSiteSettings, isCatalogModuleEnabled } from '@/core/settings'
import type { FormFieldDef } from '@/modules/forms/api'
import { loadFormDefinition } from '@/modules/forms/api.server'

import { ensureSeededStatuses, listStatuses } from '../store'
import { statusListLabel } from '../status-rules'
import { OnboardingApplyForm } from './apply-form'

type Args = { params: Promise<{ locale: string }> }

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Apply',
    description: 'Start an Onboarding application.',
    robots: { index: false, follow: false },
  }
}

/** Public applicant view. Recruiting Forms definition → user + submission + sign-in. */
export default async function OnboardingApplyPage({ params }: Args) {
  const { locale: localeParam } = await params
  if (!isValidLocaleCode(localeParam)) notFound()
  const locale = requireContentLocale(localeParam)
  setRequestLocale(locale)

  const settings = await getSiteSettings()
  if (!isCatalogModuleEnabled(settings, MODULE_IDS.onboarding)) notFound()

  const session = await getAppSession()
  if (session?.user?.id) {
    redirect('/account/onboarding')
  }

  const statuses = await ensureSeededStatuses().catch(() => listStatuses().catch(() => []))
  const recruiting = statuses.find((status) => status.phase === 'recruiting')
  const label = recruiting ? statusListLabel(recruiting) : 'Apply'
  const nextStep = recruiting?.nextStepMessage.trim() ?? ''
  const definitionId = recruiting?.formDefinitionId?.trim() ?? ''
  const actionChip = recruiting?.actionChip?.trim() || 'Apply'

  let fields: FormFieldDef[] = []
  let definitionMissing = !definitionId
  if (definitionId) {
    const loaded = await loadFormDefinition(definitionId)
    if (loaded.isFallback && loaded.source !== 'database') {
      definitionMissing = true
    } else {
      fields = loaded.document.fields
    }
  }

  return (
    <div className="sf-onboarding-apply">
      <h1>{label || 'Apply'}</h1>
      <p className="lede">
        {nextStep ||
          'Complete the application form. We create your account and open your onboarding home.'}
      </p>
      <section className="sf-onboarding-card">
        <div className="sf-onboarding-card-head">
          <h2>Application</h2>
        </div>
        <div className="sf-onboarding-card-body">
          {definitionMissing ? (
            <p className="sf-onboarding-apply-error" role="alert">
              The recruiting form is not configured yet. Ask staff to attach a Forms definition to
              the recruiting status.
            </p>
          ) : (
            <OnboardingApplyForm
              definitionId={definitionId}
              fields={fields}
              submitLabel={actionChip}
            />
          )}
        </div>
      </section>
    </div>
  )
}
