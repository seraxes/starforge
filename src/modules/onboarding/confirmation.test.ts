import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  fillEventConfirmation,
  formatConfirmationClipboard,
  ONBOARDING_EVENT_CONFIRM_STARTER_IDS,
  sendEventConfirmation,
  type FillConfirmationDeps,
  type SendConfirmationDeps,
} from './confirmation'

const RIDEALONG_TPL = ONBOARDING_EVENT_CONFIRM_STARTER_IDS.ridealong
const STORED_SUBJECT = 'Ride-along confirmation'
const STORED_BODY =
  'Hi {{name}},\n\nYour ride-along is confirmed.\nDate: {{date}}\nTime: {{time}}\nDepot: {{depot}}\nAddress: {{address}}\nTrainer: {{trainerName}} {{trainerPhone}}\n\n— Onboarding'

function renderString(source: string, payload: Record<string, unknown>): string {
  return source.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_full, path: string) => {
    const value = payload[path]
    return value == null ? '' : String(value)
  })
}

function memoryFillDeps(
  overrides?: Partial<FillConfirmationDeps> & { enabled?: boolean; templateId?: string },
): {
  deps: FillConfirmationDeps
  updateCalls: unknown[]
} {
  const updateCalls: unknown[] = []
  const templateId = overrides?.templateId ?? RIDEALONG_TPL
  const enabled = overrides?.enabled !== false
  const deps: FillConfirmationDeps = {
    isEnabled: overrides?.isEnabled ?? enabled,
    findTemplate:
      overrides?.findTemplate ??
      (async (id) =>
        id === templateId
          ? { id: templateId, subject: STORED_SUBJECT, bodyText: STORED_BODY }
          : null),
    renderString: overrides?.renderString ?? renderString,
    updateTemplate:
      overrides?.updateTemplate ??
      (async (input) => {
        updateCalls.push(input)
      }),
  }
  return { deps, updateCalls }
}

function memorySendDeps(
  overrides?: Partial<SendConfirmationDeps> & { enabled?: boolean },
): {
  deps: SendConfirmationDeps
  emits: Array<{
    triggerKey: string
    oneShotSubject: string
    oneShotBody: string
  }>
  mailLogs: Array<{
    channel: string
    subject: string
    body: string
    toEmail: string
    userId: string
  }>
  updateCalls: unknown[]
} {
  const emits: Array<{
    triggerKey: string
    oneShotSubject: string
    oneShotBody: string
  }> = []
  const mailLogs: Array<{
    channel: string
    subject: string
    body: string
    toEmail: string
    userId: string
  }> = []
  const updateCalls: unknown[] = []
  const enabled = overrides?.enabled !== false

  const deps: SendConfirmationDeps = {
    isEnabled: overrides?.isEnabled ?? enabled,
    listEnabledRules:
      overrides?.listEnabledRules ??
      (async () => [
        {
          triggerKey: 'product:onboarding/event_ridealong',
          templateId: RIDEALONG_TPL,
          enabled: true,
        },
      ]),
    emitMail:
      overrides?.emitMail ??
      (async (input) => {
        emits.push({
          triggerKey: input.triggerKey,
          oneShotSubject: input.oneShotSubject,
          oneShotBody: input.oneShotBody,
        })
      }),
    recordMailLog:
      overrides?.recordMailLog ??
      (async (input) => {
        mailLogs.push({
          channel: input.channel,
          subject: input.subject,
          body: input.body,
          toEmail: input.toEmail,
          userId: input.userId,
        })
      }),
    updateTemplate:
      overrides?.updateTemplate ??
      (async (input) => {
        updateCalls.push(input)
      }),
  }

  return { deps, emits, mailLogs, updateCalls }
}

const fillInput = {
  templateId: RIDEALONG_TPL,
  personName: 'Ada Driver',
  personEmail: 'ada@example.test',
  depot: 'North depot',
  date: '2026-12-10',
  time: '09:30',
  address: '1 Depot Road',
  trainerName: 'Bea Trainer',
  trainerPhone: '+361111',
}

describe('fillEventConfirmation', () => {
  it('fills the starter with depot, date, time, address, and trainer (success path)', async () => {
    const { deps, updateCalls } = memoryFillDeps()
    const door = await fillEventConfirmation(fillInput, deps)

    assert.equal(door.ok, true)
    if (!door.ok) return
    assert.equal(door.value.ok, true)
    if (!door.value.ok) return

    assert.equal(door.value.draft.templateId, RIDEALONG_TPL)
    assert.equal(door.value.draft.toEmail, 'ada@example.test')
    assert.equal(door.value.draft.subject, STORED_SUBJECT)
    assert.match(door.value.draft.body, /Ada Driver/)
    assert.match(door.value.draft.body, /2026-12-10/)
    assert.match(door.value.draft.body, /09:30/)
    assert.match(door.value.draft.body, /North depot/)
    assert.match(door.value.draft.body, /1 Depot Road/)
    assert.match(door.value.draft.body, /Bea Trainer/)
    assert.match(door.value.draft.body, /\+361111/)
    assert.equal(updateCalls.length, 0)
  })

  it('refuses an empty template id and does not look up a template (failure path)', async () => {
    let findCalls = 0
    const { deps, updateCalls } = memoryFillDeps({
      findTemplate: async () => {
        findCalls += 1
        return null
      },
    })
    const door = await fillEventConfirmation({ ...fillInput, templateId: '' }, deps)

    assert.equal(door.ok, true)
    if (!door.ok) return
    assert.equal(door.value.ok, false)
    if (door.value.ok) return
    assert.match(door.value.error, /no confirmation template/i)
    assert.equal(findCalls, 0)
    assert.equal(updateCalls.length, 0)
  })

  it('refuses a missing template', async () => {
    const { deps } = memoryFillDeps({
      findTemplate: async () => null,
    })
    const door = await fillEventConfirmation(fillInput, deps)
    assert.equal(door.ok, true)
    if (!door.ok) return
    assert.equal(door.value.ok, false)
    if (door.value.ok) return
    assert.match(door.value.error, /not found/i)
  })
})

describe('sendEventConfirmation', () => {
  it('emits one-shot text, writes a mail log, and leaves the template untouched (success path)', async () => {
    const { deps, emits, mailLogs, updateCalls } = memorySendDeps()
    const editedSubject = 'Edited ride-along'
    const editedBody = 'Hi Ada — staff edited this send only.'

    const door = await sendEventConfirmation(
      {
        templateId: RIDEALONG_TPL,
        eventKind: 'ridealong',
        userId: 'user_1',
        toEmail: 'ada@example.test',
        subject: editedSubject,
        body: editedBody,
        senderUserId: 'staff_1',
        personName: 'Ada Driver',
      },
      deps,
    )

    assert.equal(door.ok, true)
    if (!door.ok) return
    assert.equal(door.value.ok, true)
    if (!door.value.ok) return
    assert.equal(door.value.channel, 'event_ridealong')

    assert.equal(emits.length, 1)
    assert.equal(emits[0]?.triggerKey, 'product:onboarding/event_ridealong')
    assert.equal(emits[0]?.oneShotSubject, editedSubject)
    assert.equal(emits[0]?.oneShotBody, editedBody)

    assert.equal(mailLogs.length, 1)
    assert.equal(mailLogs[0]?.channel, 'event_ridealong')
    assert.equal(mailLogs[0]?.subject, editedSubject)
    assert.equal(mailLogs[0]?.body, editedBody)
    assert.equal(mailLogs[0]?.toEmail, 'ada@example.test')
    assert.equal(mailLogs[0]?.userId, 'user_1')

    assert.equal(updateCalls.length, 0)
  })

  it('refuses an empty template id and does not emit or write a mail log (failure path)', async () => {
    const { deps, emits, mailLogs, updateCalls } = memorySendDeps()
    const door = await sendEventConfirmation(
      {
        templateId: '',
        eventKind: 'ridealong',
        userId: 'user_1',
        toEmail: 'ada@example.test',
        subject: 'Nope',
        body: 'Nope',
        senderUserId: 'staff_1',
        personName: 'Ada',
      },
      deps,
    )

    assert.equal(door.ok, true)
    if (!door.ok) return
    assert.equal(door.value.ok, false)
    if (door.value.ok) return
    assert.match(door.value.error, /no confirmation template/i)
    assert.equal(emits.length, 0)
    assert.equal(mailLogs.length, 0)
    assert.equal(updateCalls.length, 0)
  })

  it('refuses when no enabled rule matches a custom template id', async () => {
    const { deps, emits, mailLogs } = memorySendDeps({
      listEnabledRules: async () => [
        {
          triggerKey: 'product:onboarding/event_ridealong',
          templateId: RIDEALONG_TPL,
          enabled: true,
        },
      ],
    })
    const door = await sendEventConfirmation(
      {
        templateId: 'tpl-custom-only',
        eventKind: 'customday',
        userId: 'user_1',
        toEmail: 'ada@example.test',
        subject: 'Custom',
        body: 'Body',
        senderUserId: 'staff_1',
        personName: 'Ada',
      },
      deps,
    )

    assert.equal(door.ok, true)
    if (!door.ok) return
    assert.equal(door.value.ok, false)
    if (door.value.ok) return
    assert.match(door.value.error, /no enabled/i)
    assert.equal(emits.length, 0)
    assert.equal(mailLogs.length, 0)
  })
})

describe('formatConfirmationClipboard', () => {
  it('formats subject and body for Copy and writes nothing', () => {
    const text = formatConfirmationClipboard('Subject line', 'Body line')
    assert.equal(text, 'Subject line\n\nBody line')
  })
})
