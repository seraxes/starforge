/**
 * Event confirmation fill / send — Email Manager owns the template and the send.
 * Onboarding fills one copy, may edit it for this send only, emits via
 * emitEmailTrigger (one-shot subject/body), and stores the filled text on the
 * mail log. Never calls getMailer() or updateEmailTemplate.
 * Injectable deps keep unit tests free of DB / Email Manager.
 */

import { runOnboardingDoor, type OnboardingDoorResult } from './door'
import type { OnboardingMailChannel } from './procedure-rules'

/** Stable starter template ids (match email-starters.ts). */
export const ONBOARDING_EVENT_CONFIRM_STARTER_IDS = {
  ridealong: 'tpl-onboarding-event-ridealong-default',
  trialday: 'tpl-onboarding-event-trialday-default',
  testday: 'tpl-onboarding-event-testday-default',
} as const

const STARTER_TRIGGER_BY_TEMPLATE: Record<string, string> = {
  [ONBOARDING_EVENT_CONFIRM_STARTER_IDS.ridealong]: 'product:onboarding/event_ridealong',
  [ONBOARDING_EVENT_CONFIRM_STARTER_IDS.trialday]: 'product:onboarding/event_trialday',
  [ONBOARDING_EVENT_CONFIRM_STARTER_IDS.testday]: 'product:onboarding/event_testday',
}

const STARTER_CHANNEL_BY_TEMPLATE: Record<string, OnboardingMailChannel> = {
  [ONBOARDING_EVENT_CONFIRM_STARTER_IDS.ridealong]: 'event_ridealong',
  [ONBOARDING_EVENT_CONFIRM_STARTER_IDS.trialday]: 'event_trialday',
  [ONBOARDING_EVENT_CONFIRM_STARTER_IDS.testday]: 'event_testday',
}

const CHANNEL_BY_KIND: Record<string, OnboardingMailChannel> = {
  ridealong: 'event_ridealong',
  trialday: 'event_trialday',
  testday: 'event_testday',
}

export type ConfirmationMergeFields = {
  name: string
  email: string
  date: string
  time: string
  depot: string
  address: string
  trainerName: string
  trainerPhone: string
  examUrl?: string
}

export type ConfirmationDraft = {
  templateId: string
  subject: string
  body: string
  toEmail: string
}

export type ConfirmationTemplate = {
  id: string
  subject: string
  bodyText: string
}

export type ConfirmationRuleRef = {
  triggerKey: string
  templateId: string
  enabled: boolean
}

export type FillConfirmationDeps = {
  isEnabled: boolean | (() => boolean | Promise<boolean>)
  findTemplate: (templateId: string) => Promise<ConfirmationTemplate | null>
  renderString: (source: string, payload: Record<string, unknown>) => string
  /** Must not be called on fill. Tests assert. */
  updateTemplate?: (input: unknown) => Promise<unknown>
}

export type SendConfirmationDeps = {
  isEnabled: boolean | (() => boolean | Promise<boolean>)
  listEnabledRules: () => Promise<ConfirmationRuleRef[]>
  emitMail: (input: {
    triggerKey: string
    payload: Record<string, unknown>
    oneShotSubject: string
    oneShotBody: string
  }) => Promise<void>
  recordMailLog: (input: {
    userId: string
    channel: OnboardingMailChannel
    subject: string
    body: string
    toEmail: string
    senderUserId: string
  }) => Promise<void>
  /** Must not be called on send. Tests assert. */
  updateTemplate?: (input: unknown) => Promise<unknown>
}

export type FillConfirmationInput = {
  templateId: string
  personName: string
  personEmail: string
  depot: string
  date: string
  time: string
  address: string
  trainerName: string
  trainerPhone: string
  examUrl?: string
}

export type SendConfirmationInput = {
  templateId: string
  eventKind: string
  userId: string
  toEmail: string
  subject: string
  body: string
  senderUserId: string
  /** Merge payload fields for audience / conditions (email, name, …). */
  personName: string
}

export type FillConfirmationResult =
  | { ok: true; draft: ConfirmationDraft }
  | { ok: false; error: string }

export type SendConfirmationResult =
  | { ok: true; channel: OnboardingMailChannel }
  | { ok: false; error: string }

export function buildConfirmationMergePayload(
  input: ConfirmationMergeFields,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: input.name,
    email: input.email,
    date: input.date,
    time: input.time,
    depot: input.depot,
    address: input.address,
    trainerName: input.trainerName,
    trainerPhone: input.trainerPhone,
  }
  if (input.examUrl != null && String(input.examUrl).trim()) {
    payload.examUrl = String(input.examUrl).trim()
  }
  return payload
}

/** Clipboard text for Copy — writes nothing. */
export function formatConfirmationClipboard(subject: string, body: string): string {
  return `${subject}\n\n${body}`
}

export function mailChannelForConfirmation(
  templateId: string,
  eventKind: string,
): OnboardingMailChannel {
  const fromStarter = STARTER_CHANNEL_BY_TEMPLATE[templateId.trim()]
  if (fromStarter) return fromStarter
  const fromKind = CHANNEL_BY_KIND[eventKind.trim()]
  if (fromKind) return fromKind
  return 'event_confirm'
}

/**
 * Resolve the emit trigger for a confirmation template.
 * Seeded starters use their known trigger; otherwise the trigger of an enabled
 * rule that already points at that template id. No match → null.
 */
export function resolveConfirmationTriggerKey(
  templateId: string,
  rules: ConfirmationRuleRef[],
): string | null {
  const id = templateId.trim()
  if (!id) return null
  const starter = STARTER_TRIGGER_BY_TEMPLATE[id]
  if (starter) return starter
  const match = rules.find(
    (rule) => rule.enabled && rule.templateId.trim() === id && rule.triggerKey.trim(),
  )
  return match ? match.triggerKey.trim() : null
}

/**
 * Fill a one-shot copy of the event type’s Email Manager template.
 * Empty or missing template refuses. Does not write the template row.
 */
export async function fillEventConfirmation(
  input: FillConfirmationInput,
  deps: FillConfirmationDeps,
): Promise<OnboardingDoorResult<FillConfirmationResult>> {
  return runOnboardingDoor(deps.isEnabled, async () => {
    const templateId = String(input.templateId ?? '').trim()
    if (!templateId) {
      return { ok: false, error: 'This event type has no confirmation template.' }
    }

    const template = await deps.findTemplate(templateId)
    if (!template) {
      return { ok: false, error: 'Confirmation template was not found.' }
    }

    const toEmail = String(input.personEmail ?? '').trim().toLowerCase()
    if (!toEmail || !toEmail.includes('@')) {
      return { ok: false, error: 'Person email is required.' }
    }

    const payload = buildConfirmationMergePayload({
      name: String(input.personName ?? '').trim(),
      email: toEmail,
      date: String(input.date ?? '').trim(),
      time: String(input.time ?? '').trim(),
      depot: String(input.depot ?? '').trim(),
      address: String(input.address ?? '').trim(),
      trainerName: String(input.trainerName ?? '').trim(),
      trainerPhone: String(input.trainerPhone ?? '').trim(),
      examUrl: input.examUrl,
    })

    const subject = deps.renderString(template.subject, payload).trim() || '(no subject)'
    const body = deps.renderString(template.bodyText, payload)

    return {
      ok: true,
      draft: {
        templateId,
        subject,
        body,
        toEmail,
      },
    }
  })
}

/**
 * Send the (possibly staff-edited) confirmation draft via Email Manager.
 * Empty template id refuses and does not emit or write a mail log.
 * Does not call updateEmailTemplate.
 */
export async function sendEventConfirmation(
  input: SendConfirmationInput,
  deps: SendConfirmationDeps,
): Promise<OnboardingDoorResult<SendConfirmationResult>> {
  return runOnboardingDoor(deps.isEnabled, async () => {
    const templateId = String(input.templateId ?? '').trim()
    if (!templateId) {
      return { ok: false, error: 'This event type has no confirmation template.' }
    }

    const toEmail = String(input.toEmail ?? '').trim().toLowerCase()
    if (!toEmail || !toEmail.includes('@')) {
      return { ok: false, error: 'Person email is required.' }
    }

    const subject = String(input.subject ?? '').trim() || '(no subject)'
    const body = String(input.body ?? '')
    const userId = String(input.userId ?? '').trim()
    if (!userId) {
      return { ok: false, error: 'Person id is required.' }
    }

    const rules = await deps.listEnabledRules()
    const triggerKey = resolveConfirmationTriggerKey(templateId, rules)
    if (!triggerKey) {
      return {
        ok: false,
        error: 'No enabled Email Manager rule points at this confirmation template.',
      }
    }

    const channel = mailChannelForConfirmation(templateId, input.eventKind)
    const personName = String(input.personName ?? '').trim()

    await deps.emitMail({
      triggerKey,
      payload: {
        name: personName,
        email: toEmail,
        subject,
        body,
      },
      oneShotSubject: subject,
      oneShotBody: body,
    })

    await deps.recordMailLog({
      userId,
      channel,
      subject,
      body,
      toEmail,
      senderUserId: String(input.senderUserId ?? '').trim(),
    })

    return { ok: true, channel }
  })
}
