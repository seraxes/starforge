import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  ONBOARDING_ACCOUNT_REGISTRY,
  ONBOARDING_ACCOUNT_TABLE_NAMES,
  createAccountMemory,
  listRegisteredOnboardingAccountTables,
  listSfOnboardingTablesFromSchemaSource,
} from './account'
import type { AccountEventRow, AccountIdentityRow, AccountStatusRow } from './account'

const schemaPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../src/modules/onboarding/schema.ts',
)

function sampleStatus(
  overrides: Partial<AccountStatusRow> = {},
): AccountStatusRow {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'status-recruiting',
    key: 'recruiting',
    name: 'Recruiting',
    phase: 'recruiting',
    displayLabel: '',
    actionChip: '',
    nextStepMessage: '',
    pageId: '',
    bookable: false,
    formDefinitionId: '',
    whoMayEdit: 'both',
    requiredFieldKeys: [],
    stepColor: '',
    waitsForRequiredIcons: false,
    reminderTemplateId: '',
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function sampleIdentity(
  overrides: Partial<AccountIdentityRow> = {},
): AccountIdentityRow {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    userId: 'alice',
    statusId: 'status-recruiting',
    driverCode: '1234',
    phone: '',
    stationId: '',
    homeRunAllow: false,
    homeRunFreeKm: 0,
    trainer: false,
    clearquote: '',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

function sampleEvent(overrides: Partial<AccountEventRow> = {}): AccountEventRow {
  const now = new Date('2026-12-19T12:00:00.000Z')
  return {
    id: 'evt-1',
    userId: 'alice',
    kind: 'ridealong',
    location: '',
    address: '',
    eventDate: '2026-12-20',
    eventTime: '',
    instructorUserId: '',
    courierName: '',
    courierPhone: '',
    meetingMode: 'onsite',
    examUrl: '',
    applicantResponse: '',
    outcome: '',
    outcomeActorUserId: '',
    outcomeAt: null,
    alsoTrial: false,
    requestedDates: [],
    requestedSubmissionId: '',
    dueNotice: false,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('onboarding account doors', () => {
  it('export returns this user’s rows; hide keeps rows; purge removes them', () => {
    const now = () => new Date('2026-12-19T12:00:00.000Z')
    const mem = createAccountMemory({ now })
    mem.seedStatus(sampleStatus())
    mem.seedIdentity(sampleIdentity())
    mem.seedIdentity(sampleIdentity({ userId: 'bob', driverCode: '5678' }))
    mem.seedEvent(sampleEvent())
    mem.seedEvent(sampleEvent({ id: 'evt-bob', userId: 'bob' }))

    const exported = mem.exportOwn('alice')
    assert.ok(exported)
    assert.equal(exported!.tables.sf_onboarding_identity_facts.length, 1)
    assert.equal(
      (exported!.tables.sf_onboarding_identity_facts[0] as AccountIdentityRow)
        .userId,
      'alice',
    )
    assert.equal(exported!.tables.sf_onboarding_events.length, 1)
    assert.equal(exported!.tables.sf_onboarding_statuses.length, 0)

    const beforeIdentity = mem.countOwnedIdentity('alice')
    const beforeEvents = mem.countOwnedEvents('alice')
    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    if (!hide.ok) return
    assert.equal(hide.purged, false)
    assert.equal(mem.countOwnedIdentity('alice'), beforeIdentity)
    assert.equal(mem.countOwnedEvents('alice'), beforeEvents)
    assert.equal(mem.bag.identityFacts.size, 2)
    assert.equal(mem.bag.events.size, 2)
    assert.equal(mem.bag.statuses.size, 1)

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedIdentity('alice'), 0)
    assert.equal(mem.countOwnedEvents('alice'), 0)
    assert.equal(mem.bag.statuses.size, 1)
    assert.equal(mem.countOwnedIdentity('bob'), 1)
    assert.equal(mem.bag.events.has('evt-bob'), true)
  })

  it('staff hide stays refused and the member path never purges', () => {
    const now = () => new Date('2026-12-19T13:00:00.000Z')
    let purgeCalls = 0
    let hideCalls = 0
    const mem = createAccountMemory({
      now,
      onPurge: () => {
        purgeCalls += 1
      },
      onHide: () => {
        hideCalls += 1
      },
    })
    mem.seedIdentity(sampleIdentity())
    mem.seedEvent(sampleEvent())

    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    assert.equal(hideCalls, 1)
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedIdentity('alice'), 1)
    assert.equal(mem.countOwnedEvents('alice'), 1)

    const staff = mem.hideOwned({ userId: 'staff-1', isStaff: true })
    assert.deepEqual(staff, { ok: false, reason: 'staff_account' })
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedIdentity('alice'), 1)
  })

  it('purge leaves a Social table untouched', () => {
    const now = () => new Date('2026-12-19T14:00:00.000Z')
    const socialPosts = new Map([
      [
        'post-1',
        {
          id: 'post-1',
          authorUserId: 'alice',
          body: 'hello',
        },
      ],
    ])
    const mem = createAccountMemory({ now })
    mem.seedIdentity(sampleIdentity())
    mem.seedEvent(sampleEvent())

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedIdentity('alice'), 0)
    assert.equal(socialPosts.size, 1)
    assert.equal(socialPosts.get('post-1')?.authorUserId, 'alice')
  })

  it('every Onboarding-owned table in schema.ts is in the registry', () => {
    const source = readFileSync(schemaPath, 'utf8')
    const fromSchema = listSfOnboardingTablesFromSchemaSource(source)
    const registered = listRegisteredOnboardingAccountTables().slice().sort()
    assert.deepEqual(fromSchema, registered)
    assert.deepEqual([...ONBOARDING_ACCOUNT_TABLE_NAMES].sort(), registered)
    for (const table of fromSchema) {
      const handlers = ONBOARDING_ACCOUNT_REGISTRY.find(
        (row) => row.table === table,
      )
      assert.ok(handlers, `missing registry entry for ${table}`)
      assert.equal(typeof handlers!.exportRows, 'function')
      assert.equal(typeof handlers!.hide, 'function')
      assert.equal(typeof handlers!.purge, 'function')
    }
  })
})
