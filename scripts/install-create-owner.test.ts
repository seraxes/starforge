import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { describe, it } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')

function runCreateOwner(env: NodeJS.ProcessEnv) {
  return spawnSync(
    process.execPath,
    ['node_modules/tsx/dist/cli.mjs', 'scripts/install-create-owner.mts'],
    {
      cwd: root,
      env,
      encoding: 'utf8',
      timeout: 45_000,
    },
  )
}

describe('install-create-owner with Redis configured', () => {
  it('fail: refuses to run without STARFORGE_SEEDING', () => {
    const result = runCreateOwner({
      ...process.env,
      STARFORGE_SEEDING: '',
      STARFORGE_ALLOW_PRODUCTION_SEED: '',
      REDIS_URL: 'redis://127.0.0.1:6399',
      DATABASE_URL: 'postgresql://starforge:starforge@127.0.0.1:1/starforge',
    })
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
    assert.notEqual(result.status, 0)
    assert.match(output, /STARFORGE_SEEDING=1 is required/)
    assert.doesNotMatch(output, /require is not defined/)
  })

  it('pass: REDIS_URL loads auth without a CommonJS require', () => {
    const result = runCreateOwner({
      ...process.env,
      STARFORGE_SEEDING: '1',
      STARFORGE_ALLOW_PRODUCTION_SEED: '',
      SF_INSTALL_OWNER_NAME: 'Install Owner',
      SF_INSTALL_OWNER_EMAIL: 'owner@example.com',
      SF_INSTALL_OWNER_PASSWORD: 'password12',
      BETTER_AUTH_SECRET: 'installer-test-secret-installer-test',
      NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3000',
      REDIS_URL: 'redis://127.0.0.1:6399',
      DATABASE_URL: 'postgresql://starforge:starforge@127.0.0.1:1/starforge',
    })
    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
    assert.doesNotMatch(output, /require is not defined/)
    assert.doesNotMatch(output, /created /)
    assert.notEqual(result.status, 0)
    assert.match(output, /Failed query: select "id", "email" from "sf_users"/)
  })
})
