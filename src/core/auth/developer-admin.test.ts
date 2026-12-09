import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  emailIsPlatformOwner,
  emptyDeveloperAdminEmailsGrantAllAdmins,
  getDeveloperAdminEmails,
  getPlatformOwnerEmail,
  userIsDeveloperAdmin,
} from './developer-admin'

describe('getDeveloperAdminEmails', () => {
  it('parses comma-separated emails', () => {
    assert.deepEqual(
      getDeveloperAdminEmails({
        STARFORGE_DEVELOPER_ADMIN_EMAILS: ' Ada@Example.com , bob@x.io ',
      }),
      ['ada@example.com', 'bob@x.io'],
    )
  })

  it('returns empty when unset', () => {
    assert.deepEqual(getDeveloperAdminEmails({}), [])
    assert.deepEqual(getDeveloperAdminEmails({ STARFORGE_DEVELOPER_ADMIN_EMAILS: '  ,' }), [])
  })
})

describe('platform owner', () => {
  it('pass: the first developer email is the owner', () => {
    const env = { STARFORGE_DEVELOPER_ADMIN_EMAILS: ' Ada@Example.com , bob@x.io ' }
    assert.equal(getPlatformOwnerEmail(env), 'ada@example.com')
    assert.equal(emailIsPlatformOwner('ada@example.com', env), true)
    assert.equal(emailIsPlatformOwner(' Ada@Example.com ', env), true)
  })

  it('fail: a later developer is not the owner, and an empty list names nobody', () => {
    const env = { STARFORGE_DEVELOPER_ADMIN_EMAILS: 'ada@example.com, bob@x.io' }
    assert.equal(emailIsPlatformOwner('bob@x.io', env), false)
    assert.equal(getPlatformOwnerEmail({ STARFORGE_DEVELOPER_ADMIN_EMAILS: '' }), '')
    assert.equal(emailIsPlatformOwner('ada@example.com', { NODE_ENV: 'development' }), false)
  })
})

describe('emptyDeveloperAdminEmailsGrantAllAdmins', () => {
  it('is false in production (fail-closed)', () => {
    assert.equal(emptyDeveloperAdminEmailsGrantAllAdmins({ NODE_ENV: 'production' }), false)
  })

  it('is true outside production (local-friendly)', () => {
    assert.equal(emptyDeveloperAdminEmailsGrantAllAdmins({ NODE_ENV: 'development' }), true)
    assert.equal(emptyDeveloperAdminEmailsGrantAllAdmins({ NODE_ENV: 'test' }), true)
    assert.equal(emptyDeveloperAdminEmailsGrantAllAdmins({}), true)
  })
})

describe('userIsDeveloperAdmin', () => {
  const admin = { role: 'admin', email: 'admin@starforge.local' }
  const developer = { role: 'developer', email: 'dev@starforge.local' }
  const member = { role: 'member', email: 'member@starforge.local' }

  it('role=developer unlocks without being on the email list', () => {
    assert.equal(
      userIsDeveloperAdmin(developer, {
        NODE_ENV: 'production',
        STARFORGE_DEVELOPER_ADMIN_EMAILS: 'other@example.com',
      }),
      true,
    )
  })

  it('admin alone does not unlock in production when the list is non-empty and excludes them', () => {
    assert.equal(
      userIsDeveloperAdmin(admin, {
        NODE_ENV: 'production',
        STARFORGE_DEVELOPER_ADMIN_EMAILS: 'other@example.com',
      }),
      false,
    )
  })

  it('listed email unlocks even when the session role has not refreshed yet', () => {
    assert.equal(
      userIsDeveloperAdmin(member, {
        NODE_ENV: 'production',
        STARFORGE_DEVELOPER_ADMIN_EMAILS: 'member@starforge.local',
      }),
      true,
    )
  })

  it('unlisted member stays denied', () => {
    assert.equal(
      userIsDeveloperAdmin(member, {
        NODE_ENV: 'development',
        STARFORGE_DEVELOPER_ADMIN_EMAILS: 'other@starforge.local',
      }),
      false,
    )
  })

  it('fail-closed: empty list grants nobody in production unless role=developer', () => {
    assert.equal(
      userIsDeveloperAdmin(admin, {
        NODE_ENV: 'production',
        STARFORGE_DEVELOPER_ADMIN_EMAILS: '',
      }),
      false,
    )
    assert.equal(
      userIsDeveloperAdmin(developer, {
        NODE_ENV: 'production',
        STARFORGE_DEVELOPER_ADMIN_EMAILS: '',
      }),
      true,
    )
  })

  it('local-friendly: empty list grants all app admins outside production', () => {
    assert.equal(
      userIsDeveloperAdmin(admin, {
        NODE_ENV: 'development',
        STARFORGE_DEVELOPER_ADMIN_EMAILS: '',
      }),
      true,
    )
    assert.equal(
      userIsDeveloperAdmin(member, {
        NODE_ENV: 'development',
        STARFORGE_DEVELOPER_ADMIN_EMAILS: '',
      }),
      false,
    )
  })

  it('matches allowlist when set (any NODE_ENV)', () => {
    assert.equal(
      userIsDeveloperAdmin(admin, {
        NODE_ENV: 'production',
        STARFORGE_DEVELOPER_ADMIN_EMAILS: 'admin@starforge.local',
      }),
      true,
    )
    assert.equal(
      userIsDeveloperAdmin(admin, {
        NODE_ENV: 'production',
        STARFORGE_DEVELOPER_ADMIN_EMAILS: 'other@example.com',
      }),
      false,
    )
  })
})
