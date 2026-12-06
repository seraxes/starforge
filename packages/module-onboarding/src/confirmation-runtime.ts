/**
 * Production wiring for event confirmation fill / send.
 * Uses Email Manager public doors only. Never calls getMailer() or
 * updateEmailTemplate.
 */

import 'server-only'

import { renderEmailTemplateString } from '@/modules/email-manager/api'

import {
  fillEventConfirmation,
  sendEventConfirmation,
  type FillConfirmationDeps,
  type FillConfirmationInput,
  type FillConfirmationResult,
  type SendConfirmationDeps,
  type SendConfirmationInput,
  type SendConfirmationResult,
} from './confirmation'
import type { OnboardingDoorResult } from './door'
import { recordMailLog } from './procedure-store'

async function findTemplate(templateId: string) {
  const { findEmailTemplateById } = await import('@/modules/email-manager/api.server')
  const row = await findEmailTemplateById(templateId)
  if (!row) return null
  return {
    id: row.id,
    subject: row.subject,
    bodyText: row.bodyText,
  }
}

async function listEnabledRules() {
  const { listEmailRules } = await import('@/modules/email-manager/api.server')
  const rows = await listEmailRules({ enabledOnly: true })
  return rows.map((row) => ({
    triggerKey: row.triggerKey,
    templateId: row.templateId,
    enabled: row.enabled,
  }))
}

async function emitConfirmationMail(input: {
  triggerKey: string
  payload: Record<string, unknown>
  oneShotSubject: string
  oneShotBody: string
}): Promise<void> {
  const { emitEmailTrigger, isEmailManagerEnabled } = await import(
    '@/modules/email-manager/api.server'
  )
  if (!(await isEmailManagerEnabled())) {
    throw new Error('Email Manager is disabled.')
  }
  const result = await emitEmailTrigger({
    triggerKey: input.triggerKey,
    payload: input.payload,
    oneShotSubject: input.oneShotSubject,
    oneShotBody: input.oneShotBody,
  })
  if (result.skipped && result.reason) {
    throw new Error(result.reason)
  }
  const failed = result.results.find((row) => !row.ok && !row.skipped)
  if (failed?.error) {
    throw new Error(failed.error)
  }
  if (!result.attempted && result.reason) {
    throw new Error(result.reason)
  }
}

export async function buildFillConfirmationDeps(opts: {
  isEnabled: boolean | (() => boolean | Promise<boolean>)
}): Promise<FillConfirmationDeps> {
  return {
    isEnabled: opts.isEnabled,
    findTemplate,
    renderString: renderEmailTemplateString,
  }
}

export async function buildSendConfirmationDeps(opts: {
  isEnabled: boolean | (() => boolean | Promise<boolean>)
}): Promise<SendConfirmationDeps> {
  return {
    isEnabled: opts.isEnabled,
    listEnabledRules,
    emitMail: emitConfirmationMail,
    recordMailLog: async (input) => {
      const result = await recordMailLog(input)
      if (!result.ok) throw new Error(result.error)
    },
  }
}

export async function fillEventConfirmationWithRuntime(
  input: FillConfirmationInput,
  opts: { isEnabled: boolean | (() => boolean | Promise<boolean>) },
): Promise<OnboardingDoorResult<FillConfirmationResult>> {
  const deps = await buildFillConfirmationDeps(opts)
  return fillEventConfirmation(input, deps)
}

export async function sendEventConfirmationWithRuntime(
  input: SendConfirmationInput,
  opts: { isEnabled: boolean | (() => boolean | Promise<boolean>) },
): Promise<OnboardingDoorResult<SendConfirmationResult>> {
  const deps = await buildSendConfirmationDeps(opts)
  return sendEventConfirmation(input, deps)
}
