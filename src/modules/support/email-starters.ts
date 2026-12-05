/**
 * Support Email Manager starters — templates + automatic rules (S5).
 * Idempotent ensure only. Never call getMailer() here.
 * Empty kind template ids are filled with starter template ids; set ids stay.
 */

import 'server-only'

import {
  SUPPORT_ANSWERED_TRIGGER,
  SUPPORT_CLOSED_TRIGGER,
  SUPPORT_RECEIVED_TRIGGER,
} from './triggers'
import { planFillEmptyKindTemplateIds } from './mail-rules'
import { listKindsInStore, patchKindTemplateIds } from './kinds-store'

type StarterDef = {
  tplId: string
  ruleId: string
  tplLabel: string
  ruleLabel: string
  triggerKey: string
  subject: string
  bodyText: string
}

/** Stable Email Manager template ids used for kind bindings. */
export const SUPPORT_STARTER_TEMPLATE_IDS = {
  received: 'tpl-support-received-default',
  answered: 'tpl-support-answered-default',
  closed: 'tpl-support-closed-default',
} as const

const STARTERS: StarterDef[] = [
  {
    tplId: SUPPORT_STARTER_TEMPLATE_IDS.received,
    ruleId: 'rule-support-received-default',
    tplLabel: 'Support — request received',
    ruleLabel: 'Support — notify requester received',
    triggerKey: SUPPORT_RECEIVED_TRIGGER,
    subject: 'We received your request: {{title}}',
    bodyText:
      'Hi {{name}},\n\nWe received your request “{{title}}” (status: {{status}}).\n\nOpen: {{link}}\n\n— Support',
  },
  {
    tplId: SUPPORT_STARTER_TEMPLATE_IDS.answered,
    ruleId: 'rule-support-answered-default',
    tplLabel: 'Support — request answered',
    ruleLabel: 'Support — notify requester answered',
    triggerKey: SUPPORT_ANSWERED_TRIGGER,
    subject: 'Reply on your request: {{title}}',
    bodyText:
      'Hi {{name}},\n\nThere is a new reply on “{{title}}” (status: {{status}}).\n\nOpen: {{link}}\n\n— Support',
  },
  {
    tplId: SUPPORT_STARTER_TEMPLATE_IDS.closed,
    ruleId: 'rule-support-closed-default',
    tplLabel: 'Support — request closed',
    ruleLabel: 'Support — notify requester closed',
    triggerKey: SUPPORT_CLOSED_TRIGGER,
    subject: 'Your request was closed: {{title}}',
    bodyText:
      'Hi {{name}},\n\nYour request “{{title}}” is now {{status}}.\n\nOpen: {{link}}\n\n— Support',
  },
]

const audience = { toFromPayload: ['email'] }

async function upsertStarter(starter: StarterDef): Promise<string[]> {
  const { findEmailRuleById, findEmailTemplateById, seedEmailStarter } = await import(
    '@/modules/email-manager/api.server'
  )

  const tplPayload = {
    id: starter.tplId,
    label: starter.tplLabel,
    moduleCategory: 'other' as const,
    subject: starter.subject,
    bodyText: starter.bodyText,
  }
  const rulePayload = {
    id: starter.ruleId,
    label: starter.ruleLabel,
    moduleCategory: 'other' as const,
    enabled: true,
    triggerKey: starter.triggerKey,
    mode: 'automatic' as const,
    conditions: { all: [] as [] },
    audience,
    templateId: starter.tplId,
  }

  const hadTemplate = Boolean(await findEmailTemplateById(starter.tplId))
  const hadRule = Boolean(await findEmailRuleById(starter.ruleId))
  await seedEmailStarter({ template: tplPayload, rule: rulePayload, mode: 'ensure' })
  const created: string[] = []
  if (!hadTemplate && (await findEmailTemplateById(starter.tplId))) created.push(starter.tplId)
  if (!hadRule && (await findEmailRuleById(starter.ruleId))) created.push(starter.ruleId)
  return created
}

/** Soft-fail; safe on admin page load. Inserts only when missing. */
export async function ensureSupportEmailStartersSeeded(): Promise<{
  ok: boolean
  created: string[]
}> {
  const created: string[] = []
  try {
    for (const starter of STARTERS) {
      const ids = await upsertStarter(starter)
      created.push(...ids)
    }
    return { ok: true, created }
  } catch {
    return { ok: false, created }
  }
}

/**
 * After starters exist, fill empty kind template ids with those starter ids.
 * Does not replace a set id. Does not rewrite label / who-may-open / due / status labels.
 */
export async function bindSupportEmailStarterDefaults(): Promise<{
  ok: boolean
  bound: string[]
  error?: string
}> {
  const bound: string[] = []
  try {
    await ensureSupportEmailStartersSeeded()
    const kinds = await listKindsInStore()
    for (const kind of kinds) {
      const planned = planFillEmptyKindTemplateIds({
        templateReceivedId: kind.templateReceivedId,
        templateAnsweredId: kind.templateAnsweredId,
        templateClosedId: kind.templateClosedId,
        starterReceivedId: SUPPORT_STARTER_TEMPLATE_IDS.received,
        starterAnsweredId: SUPPORT_STARTER_TEMPLATE_IDS.answered,
        starterClosedId: SUPPORT_STARTER_TEMPLATE_IDS.closed,
      })
      if (planned.filled.length === 0) continue
      const updated = await patchKindTemplateIds(kind.id, {
        templateReceivedId: planned.templateReceivedId,
        templateAnsweredId: planned.templateAnsweredId,
        templateClosedId: planned.templateClosedId,
      })
      if (!updated.ok) return { ok: false, bound, error: updated.error }
      for (const field of planned.filled) {
        bound.push(`${kind.key}:${field}`)
      }
    }
    return { ok: true, bound }
  } catch (error) {
    return {
      ok: false,
      bound,
      error:
        error instanceof Error
          ? error.message
          : 'Could not bind Support email starter templates.',
    }
  }
}
