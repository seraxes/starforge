import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { FormFieldDef } from '@/modules/forms/api'

import {
  applyOnboardingPerson,
  type ApplyDeps,
  type ApplyFieldKeys,
} from './apply'
import type { InviteDeps } from './invite'

const baseFields: FormFieldDef[] = [
  { id: 'f-name', name: 'name', type: 'text', label: 'Name', required: true },
  { id: 'f-email', name: 'email', type: 'email', label: 'Email', required: true },
  { id: 'f-phone', name: 'phone', type: 'tel', label: 'Phone', required: false },
  { id: 'f-code', name: 'driver_code', type: 'text', label: 'Driver code', required: false },
  { id: 'f-station', name: 'station_id', type: 'text', label: 'Station', required: false },
]

const defaultKeys: ApplyFieldKeys = {
  emailFieldKey: '',
  nameFieldKey: '',
  phoneFieldKey: 'phone',
  driverCodeFieldKey: 'driver_code',
  stationFieldKey: 'station_id',
}

function memoryDeps(overrides?: Partial<ApplyDeps> & { enabled?: boolean }): {
  deps: ApplyDeps
  createdUsers: Array<{ name: string; email: string; password: string }>
  submissions: Array<{ userId: string; definitionId: string; payload: Record<string, string> }>
  projected: Array<{ userId: string; driverCode?: string | null; stationId?: string }>
  signIns: Array<{ email: string; password: string }>
  mailLogs: Array<{ channel: string; toEmail: string; userId: string }>
} {
  const createdUsers: Array<{ name: string; email: string; password: string }> = []
  const submissions: Array<{
    userId: string
    definitionId: string
    payload: Record<string, string>
  }> = []
  const projected: Array<{
    userId: string
    driverCode?: string | null
    stationId?: string
  }> = []
  const signIns: Array<{ email: string; password: string }> = []
  const mailLogs: Array<{ channel: string; toEmail: string; userId: string }> = []
  const enabled = overrides?.enabled !== false

  const inviteBase: InviteDeps = {
    isEnabled: overrides?.isEnabled ?? enabled,
    findUserByEmail: overrides?.findUserByEmail ?? (async () => null),
    createUser:
      overrides?.createUser ??
      (async (input) => {
        createdUsers.push(input)
        return { id: `user_${createdUsers.length}` }
      }),
    getRecruitingStatusId: overrides?.getRecruitingStatusId ?? (async () => 'status_recruiting'),
    writeIdentity:
      overrides?.writeIdentity ??
      (async () => ({ ok: true as const })),
    createResetLink:
      overrides?.createResetLink ?? (async () => 'https://example.test/reset-password?token=abc'),
    applicationFormLink: overrides?.applicationFormLink ?? (() => 'https://example.test/account'),
    emitMail: overrides?.emitMail ?? (async () => {}),
    recordMailLog:
      overrides?.recordMailLog ??
      (async (input) => {
        mailLogs.push({
          channel: input.channel,
          toEmail: input.toEmail,
          userId: input.userId,
        })
      }),
    generatePassword: overrides?.generatePassword ?? (() => 'TestOnly!ApplyPassw0rd'),
    senderUserId: overrides?.senderUserId ?? 'staff_1',
  }

  const deps: ApplyDeps = {
    ...inviteBase,
    getRecruitingFormDefinitionId:
      overrides?.getRecruitingFormDefinitionId ?? (async () => 'form_recruiting'),
    loadFormFields: overrides?.loadFormFields ?? (async () => baseFields),
    fieldKeys: overrides?.fieldKeys ?? defaultKeys,
    storeSubmission:
      overrides?.storeSubmission ??
      (async (input) => {
        submissions.push({
          userId: input.userId,
          definitionId: input.definitionId,
          payload: input.payload as Record<string, string>,
        })
      }),
    projectFacts:
      overrides?.projectFacts ??
      (async (userId, input) => {
        projected.push({ userId, ...input })
        return { ok: true as const }
      }),
    signIn:
      overrides?.signIn ??
      (async (email, password) => {
        signIns.push({ email, password })
      }),
    evaluateFields: overrides?.evaluateFields,
  }

  return { deps, createdUsers, submissions, projected, signIns, mailLogs }
}

describe('applyOnboardingPerson', () => {
  it('creates one user, stores one submission, projects facts, and signs in (success path)', async () => {
    const { deps, createdUsers, submissions, projected, signIns, mailLogs } = memoryDeps()
    const door = await applyOnboardingPerson(
      {
        name: 'Ada Driver',
        email: 'ada@example.test',
        phone: '+361111',
        driver_code: '1234',
        station_id: 'depot_a',
      },
      deps,
    )

    assert.equal(door.ok, true)
    if (!door.ok) return
    assert.equal(door.value.ok, true)
    if (!door.value.ok) return

    assert.equal(createdUsers.length, 1)
    assert.equal(createdUsers[0]?.email, 'ada@example.test')
    assert.equal(createdUsers[0]?.name, 'Ada Driver')
    assert.equal(door.value.userId, 'user_1')
    assert.equal(door.value.definitionId, 'form_recruiting')
    assert.equal(door.value.statusId, 'status_recruiting')

    assert.equal(submissions.length, 1)
    assert.equal(submissions[0]?.userId, 'user_1')
    assert.equal(submissions[0]?.definitionId, 'form_recruiting')
    assert.equal(submissions[0]?.payload.email, 'ada@example.test')

    assert.equal(projected.length, 1)
    assert.equal(projected[0]?.userId, 'user_1')
    assert.equal(projected[0]?.driverCode, '1234')
    assert.equal(projected[0]?.stationId, 'depot_a')

    assert.equal(signIns.length, 1)
    assert.equal(signIns[0]?.email, 'ada@example.test')
    assert.equal(signIns[0]?.password, 'TestOnly!ApplyPassw0rd')
    assert.ok(!('password' in door.value))

    assert.equal(mailLogs.length, 1)
    assert.equal(mailLogs[0]?.channel, 'account_invite')
  })

  it('is refused when Onboarding is off and does not create a user (failure path)', async () => {
    const { deps, createdUsers, submissions, signIns } = memoryDeps({ enabled: false })
    let createCalled = 0
    deps.createUser = async (input) => {
      createCalled += 1
      createdUsers.push(input)
      return { id: 'should-not-exist' }
    }

    const door = await applyOnboardingPerson(
      { name: 'Blocked', email: 'blocked@example.test' },
      deps,
    )

    assert.deepEqual(door, { ok: false, reason: 'disabled' })
    assert.equal(createCalled, 0)
    assert.equal(createdUsers.length, 0)
    assert.equal(submissions.length, 0)
    assert.equal(signIns.length, 0)
  })

  it('refuses a missing email and does not create a user', async () => {
    const { deps, createdUsers, submissions, signIns } = memoryDeps()
    const door = await applyOnboardingPerson(
      { name: 'No Email', email: '', phone: '+36000' },
      deps,
    )

    assert.equal(door.ok, true)
    if (!door.ok) return
    assert.equal(door.value.ok, false)
    if (door.value.ok) return
    assert.match(door.value.error, /email/i)
    assert.equal(createdUsers.length, 0)
    assert.equal(submissions.length, 0)
    assert.equal(signIns.length, 0)
  })

  it('refuses a second apply for an existing email and does not create a user', async () => {
    const { deps, createdUsers, submissions, signIns } = memoryDeps({
      findUserByEmail: async () => ({ id: 'existing_user' }),
    })

    const door = await applyOnboardingPerson(
      { name: 'Ada Driver', email: 'ada@example.test' },
      deps,
    )

    assert.equal(door.ok, true)
    if (!door.ok) return
    assert.equal(door.value.ok, false)
    if (door.value.ok) return
    assert.match(door.value.error, /already exists/i)
    assert.equal(createdUsers.length, 0)
    assert.equal(submissions.length, 0)
    assert.equal(signIns.length, 0)
  })

  it('refuses an empty recruiting definition id and does not create a user', async () => {
    const { deps, createdUsers } = memoryDeps({
      getRecruitingFormDefinitionId: async () => '',
    })
    const door = await applyOnboardingPerson(
      { name: 'Ada', email: 'ada@example.test' },
      deps,
    )

    assert.equal(door.ok, true)
    if (!door.ok) return
    assert.equal(door.value.ok, false)
    if (door.value.ok) return
    assert.match(door.value.error, /not configured/i)
    assert.equal(createdUsers.length, 0)
  })

  it('refuses an invalid driver code before createUser', async () => {
    const { deps, createdUsers, submissions } = memoryDeps()
    let createCalled = 0
    deps.createUser = async (input) => {
      createCalled += 1
      createdUsers.push(input)
      return { id: 'should-not-exist' }
    }

    const door = await applyOnboardingPerson(
      {
        name: 'Ada Driver',
        email: 'ada@example.test',
        driver_code: '12',
      },
      deps,
    )

    assert.equal(door.ok, true)
    if (!door.ok) return
    assert.equal(door.value.ok, false)
    if (door.value.ok) return
    assert.match(door.value.error, /driver code/i)
    assert.equal(createCalled, 0)
    assert.equal(submissions.length, 0)
  })
})
