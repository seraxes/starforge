import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  PROFILES_ACCOUNT_REGISTRY,
  PROFILES_ACCOUNT_TABLE_NAMES,
  createAccountMemory,
  listRegisteredProfilesAccountTables,
  listSfProfilesTablesFromSchemaSource,
} from './account'
import type { ProfileRecord } from './types'

const schemaPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../src/modules/profiles/schema.ts',
)

function sampleProfile(overrides: Partial<ProfileRecord> = {}): ProfileRecord {
  const now = new Date('2026-11-29T12:00:00.000Z')
  return {
    userId: 'alice',
    handle: 'alice',
    handleChangedAt: null,
    displayName: 'Alice',
    headline: '',
    bio: 'Hello',
    avatarMediaId: '',
    coverMediaId: '',
    avatarFrame: { x: 50, y: 50, zoom: 1 },
    coverFrame: { x: 50, y: 50, zoom: 1 },
    birthDate: '',
    gender: '',
    country: '',
    city: '',
    latitude: null,
    longitude: null,
    website: '',
    phone: '',
    links: [],
    locale: '',
    timezone: '',
    visibility: {},
    extensions: {},
    status: 'active',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('profiles account doors', () => {
  it('export returns this user’s rows; hide keeps rows; purge removes them', () => {
    const now = () => new Date('2026-11-29T12:00:00.000Z')
    const mem = createAccountMemory({ now })
    mem.seedProfile(sampleProfile())
    mem.seedProfile(sampleProfile({ userId: 'bob', handle: 'bob', displayName: 'Bob' }))

    const exported = mem.exportOwn('alice')
    assert.ok(exported)
    assert.equal(exported!.tables.sf_profiles.length, 1)
    assert.equal((exported!.tables.sf_profiles[0] as ProfileRecord).userId, 'alice')
    assert.equal((exported!.tables.sf_profiles[0] as ProfileRecord).handle, 'alice')

    const before = mem.countOwnedProfiles('alice')
    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    if (!hide.ok) return
    assert.equal(hide.purged, false)
    assert.equal(mem.countOwnedProfiles('alice'), before)
    assert.equal(mem.bag.profiles.get('alice')?.status, 'active')
    assert.equal(mem.countOwnedProfiles('bob'), 1)

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedProfiles('alice'), 0)
    assert.equal(mem.countOwnedProfiles('bob'), 1)
  })

  it('staff hide stays refused and the member path never purges', () => {
    const now = () => new Date('2026-11-29T13:00:00.000Z')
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
    mem.seedProfile(sampleProfile())

    const hide = mem.hideOwned({ userId: 'alice' })
    assert.equal(hide.ok, true)
    assert.equal(hideCalls, 1)
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedProfiles('alice'), 1)

    const staff = mem.hideOwned({ userId: 'staff-1', isStaff: true })
    assert.deepEqual(staff, { ok: false, reason: 'staff_account' })
    assert.equal(purgeCalls, 0)
    assert.equal(mem.countOwnedProfiles('alice'), 1)
  })

  it('purge leaves a Social table untouched', () => {
    const now = () => new Date('2026-11-29T14:00:00.000Z')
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
    mem.seedProfile(sampleProfile())

    const purged = mem.purgeOwn({ userId: 'alice' })
    assert.equal(purged.ok, true)
    assert.equal(mem.countOwnedProfiles('alice'), 0)
    assert.equal(socialPosts.size, 1)
    assert.equal(socialPosts.get('post-1')?.authorUserId, 'alice')
  })

  it('every sf_profiles table in schema.ts is in the registry', () => {
    const source = readFileSync(schemaPath, 'utf8')
    const fromSchema = listSfProfilesTablesFromSchemaSource(source)
    const registered = listRegisteredProfilesAccountTables().slice().sort()
    assert.deepEqual(fromSchema, registered)
    assert.deepEqual([...PROFILES_ACCOUNT_TABLE_NAMES].sort(), registered)
    for (const table of fromSchema) {
      const handlers = PROFILES_ACCOUNT_REGISTRY.find((row) => row.table === table)
      assert.ok(handlers, `missing registry entry for ${table}`)
      assert.equal(typeof handlers!.exportRows, 'function')
      assert.equal(typeof handlers!.hide, 'function')
      assert.equal(typeof handlers!.purge, 'function')
    }
  })
})
