import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  isAppRole,
  isStaffAppRole,
  normalizeAppRole,
} from './permissions'

describe('normalizeAppRole', () => {
  it('recognizes developer and does not collapse it to member', () => {
    assert.equal(normalizeAppRole('developer'), 'developer')
    assert.equal(normalizeAppRole('admin'), 'admin')
    assert.equal(normalizeAppRole('member'), 'member')
    assert.equal(normalizeAppRole('user'), 'member')
    assert.equal(normalizeAppRole('unknown'), 'member')
  })

  it('prefers developer in a comma list', () => {
    assert.equal(normalizeAppRole('admin,developer'), 'developer')
    assert.equal(normalizeAppRole('member,admin'), 'admin')
  })
})

describe('isAppRole / isStaffAppRole', () => {
  it('accepts the three app roles', () => {
    assert.equal(isAppRole('developer'), true)
    assert.equal(isAppRole('admin'), true)
    assert.equal(isAppRole('member'), true)
    assert.equal(isAppRole('owner'), false)
  })

  it('treats admin and developer as staff', () => {
    assert.equal(isStaffAppRole('developer'), true)
    assert.equal(isStaffAppRole('admin'), true)
    assert.equal(isStaffAppRole('member'), false)
  })
})
