import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, it } from 'node:test'

import {
  MIN_GENERATED_RESET_PASSWORD_LENGTH,
  planResetAdmin,
  runResetAdmin,
} from './lib/install-reset-admin.mts'
import {
  acquireUpdateLockExclusiveCreate,
  updateLockPath,
} from './lib/install-update-lock.mts'

describe('install-reset-admin plan', () => {
  it('pass: existing plan uses supplied password and does not write env', () => {
    const planned = planResetAdmin({
      adminEmails: 'owner@example.com,other@example.com',
      passwordFromEnv: 'password12',
      argv: [],
    })
    assert.equal(planned.ok, true)
    assert.ok(planned.plan)
    if (!planned.plan) return
    assert.equal(planned.plan.email, 'owner@example.com')
    assert.equal(planned.plan.password, 'password12')
    assert.equal(planned.plan.generatedPassword, false)
    assert.equal(planned.plan.usesSignUpEmail, false)
    assert.equal(planned.plan.writesPasswordToEnvFile, false)
    assert.equal(planned.plan.envFilePlan.writesPassword, false)
    assert.deepEqual(planned.plan.envFilePlan.keysWritten, [])
    assert.equal(planned.plan.terminalPlan.printPasswordOnce, false)
    assert.equal(planned.plan.terminalPlan.password, undefined)
    assert.equal(planned.printPasswordOnce, false)
  })

  it('pass: blank password returns generated password on terminal plan only', () => {
    const planned = planResetAdmin({
      adminEmails: 'boss@example.org',
      passwordFromEnv: '',
      argv: [],
    })
    assert.equal(planned.ok, true)
    assert.ok(planned.plan)
    if (!planned.plan) return
    assert.equal(planned.plan.generatedPassword, true)
    assert.ok(planned.plan.password.length >= MIN_GENERATED_RESET_PASSWORD_LENGTH)
    assert.equal(planned.plan.terminalPlan.printPasswordOnce, true)
    assert.equal(planned.plan.terminalPlan.password, planned.plan.password)
    assert.equal(planned.plan.envFilePlan.writesPassword, false)
    assert.deepEqual(planned.plan.envFilePlan.keysWritten, [])
    assert.equal(planned.plan.writesPasswordToEnvFile, false)
    assert.equal(planned.printPasswordOnce, true)
  })

  it('fail: password on argv is refused', () => {
    const planned = planResetAdmin({
      adminEmails: 'owner@example.com',
      passwordFromEnv: 'password12',
      argv: ['--password', 'from-argv'],
    })
    assert.equal(planned.ok, false)
    assert.match(planned.detail, /password/i)
  })

  it('fail: supplied password shorter than 8 is refused', () => {
    const planned = planResetAdmin({
      adminEmails: 'owner@example.com',
      passwordFromEnv: 'short',
      argv: [],
    })
    assert.equal(planned.ok, false)
    assert.match(planned.detail, /at least 8/)
  })
})

describe('install-reset-admin run with injected lookup and setter', () => {
  it('pass: existing admin calls the setter once and does not call signUpEmail', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-reset-admin-'))
    try {
      mkdirSync(path.join(root, '.starforge'), { recursive: true })
      let setCalls = 0
      let signUpCalls = 0
      const ran = await runResetAdmin({
        installDir: root,
        adminEmails: 'owner@example.com',
        passwordFromEnv: 'password12',
        argv: [],
        runners: {
          findUserByEmail: async (email) => ({
            id: 'user-1',
            email,
          }),
          setUserPassword: async ({ userId, newPassword }) => {
            setCalls += 1
            assert.equal(userId, 'user-1')
            assert.equal(newPassword, 'password12')
          },
          signUpEmail: async () => {
            signUpCalls += 1
          },
        },
        acquireLock: acquireUpdateLockExclusiveCreate,
      })
      assert.equal(ran.ok, true)
      assert.equal(setCalls, 1)
      assert.equal(signUpCalls, 0)
      assert.equal(ran.plan?.usesSignUpEmail, false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('pass: generated password is on the terminal plan and absent from the env-file plan', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-reset-admin-gen-'))
    try {
      mkdirSync(path.join(root, '.starforge'), { recursive: true })
      const ran = await runResetAdmin({
        installDir: root,
        adminEmails: 'owner@example.com',
        passwordFromEnv: '',
        argv: [],
        runners: {
          findUserByEmail: async (email) => ({ id: 'user-1', email }),
          setUserPassword: async () => {},
        },
        acquireLock: acquireUpdateLockExclusiveCreate,
      })
      assert.equal(ran.ok, true)
      assert.ok(ran.plan)
      if (!ran.plan) return
      assert.equal(ran.plan.generatedPassword, true)
      assert.ok(ran.plan.password.length >= MIN_GENERATED_RESET_PASSWORD_LENGTH)
      assert.equal(ran.plan.terminalPlan.printPasswordOnce, true)
      assert.equal(ran.plan.terminalPlan.password, ran.plan.password)
      assert.equal(ran.plan.envFilePlan.writesPassword, false)
      assert.deepEqual(ran.plan.envFilePlan.keysWritten, [])
      assert.equal(ran.printPasswordOnce, true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: missing user does not call the setter', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-reset-admin-miss-'))
    try {
      mkdirSync(path.join(root, '.starforge'), { recursive: true })
      let setCalls = 0
      const ran = await runResetAdmin({
        installDir: root,
        adminEmails: 'missing@example.com',
        passwordFromEnv: 'password12',
        argv: [],
        runners: {
          findUserByEmail: async () => null,
          setUserPassword: async () => {
            setCalls += 1
          },
        },
        acquireLock: acquireUpdateLockExclusiveCreate,
      })
      assert.equal(ran.ok, false)
      assert.match(ran.detail, /not found/i)
      assert.equal(setCalls, 0)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: password on argv is refused before the setter', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-reset-admin-argv-'))
    try {
      mkdirSync(path.join(root, '.starforge'), { recursive: true })
      let setCalls = 0
      const ran = await runResetAdmin({
        installDir: root,
        adminEmails: 'owner@example.com',
        passwordFromEnv: 'password12',
        argv: ['--password=secret'],
        runners: {
          findUserByEmail: async (email) => ({ id: 'user-1', email }),
          setUserPassword: async () => {
            setCalls += 1
          },
        },
        acquireLock: acquireUpdateLockExclusiveCreate,
      })
      assert.equal(ran.ok, false)
      assert.match(ran.detail, /password/i)
      assert.equal(setCalls, 0)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: a held update lock does not call the setter', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'sf-reset-admin-lock-'))
    try {
      mkdirSync(path.join(root, '.starforge'), { recursive: true })
      const acquire = (lockPath: string) =>
        acquireUpdateLockExclusiveCreate(lockPath)
      const held = acquire(updateLockPath(root))
      assert.equal(held.ok, true)
      if (!held.ok) return

      let setCalls = 0
      try {
        const ran = await runResetAdmin({
          installDir: root,
          adminEmails: 'owner@example.com',
          passwordFromEnv: 'password12',
          argv: [],
          runners: {
            findUserByEmail: async (email) => ({ id: 'user-1', email }),
            setUserPassword: async () => {
              setCalls += 1
            },
          },
          acquireLock: acquire,
        })
        assert.equal(ran.ok, false)
        assert.match(ran.detail, /another update is running/i)
        assert.equal(setCalls, 0)
      } finally {
        held.lock.release()
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fail: reset-admin throws on failure so lock cleanup still runs', () => {
    const source = readFileSync(path.join('scripts', 'install-reset-admin.mts'), 'utf8')
    const failFn = source.slice(
      source.indexOf('function fail('),
      source.indexOf('function log('),
    )
    assert.match(failFn, /throw new ResetAdminFailed/)
    assert.equal(failFn.includes('process.exit('), false)
  })
})
