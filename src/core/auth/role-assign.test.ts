import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { decideSetAppUserRole } from './role-assign'

const env = {
  NODE_ENV: 'production',
  STARFORGE_DEVELOPER_ADMIN_EMAILS: 'owner@starforge.local,dev@starforge.local',
}

describe('decideSetAppUserRole', () => {
  const owner = {
    id: 'owner-1',
    role: 'developer',
    email: 'owner@starforge.local',
  }
  const developer = {
    id: 'dev-1',
    role: 'developer',
    email: 'dev@starforge.local',
  }
  const admin = {
    id: 'admin-1',
    role: 'admin',
    email: 'admin@starforge.local',
  }
  const member = {
    id: 'member-1',
    role: 'member',
    email: 'member@starforge.local',
  }

  it('pass: a developer can assign developer', () => {
    assert.deepEqual(
      decideSetAppUserRole({ actor: developer, target: member, role: 'developer', env }),
      { ok: true },
    )
  })

  it('fail: an admin cannot promote to developer', () => {
    const result = decideSetAppUserRole({
      actor: admin,
      target: member,
      role: 'developer',
      env,
    })
    assert.equal(result.ok, false)
    if (!result.ok) {
      assert.match(result.error, /Only a developer can assign/)
    }
  })

  it('fail: an admin cannot change a developer’s role', () => {
    const result = decideSetAppUserRole({
      actor: admin,
      target: developer,
      role: 'admin',
      env,
    })
    assert.equal(result.ok, false)
    if (!result.ok) {
      assert.match(result.error, /Only a developer can change/)
    }
  })

  it('fail: nobody demotes the owner off developer from Users', () => {
    const result = decideSetAppUserRole({
      actor: developer,
      target: owner,
      role: 'admin',
      env,
    })
    assert.equal(result.ok, false)
    if (!result.ok) {
      assert.match(result.error, /owner stays a developer/)
    }
  })

  it('fail: self cannot leave staff', () => {
    const result = decideSetAppUserRole({
      actor: admin,
      target: admin,
      role: 'member',
      env,
    })
    assert.equal(result.ok, false)
    if (!result.ok) {
      assert.match(result.error, /own staff role/)
    }
  })

  it('pass: an admin may set admin / member for a normal member', () => {
    assert.deepEqual(
      decideSetAppUserRole({ actor: admin, target: member, role: 'admin', env }),
      { ok: true },
    )
  })
})
