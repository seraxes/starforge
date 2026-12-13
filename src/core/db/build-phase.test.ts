/**
 * `npm run build` must not open a database connection.
 * Success: outside phase-production-build the guard does not throw.
 * Failure: pool.query and db.execute refuse, and the pool stays at zero clients.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'

import { sql } from 'drizzle-orm'

import {
  BUILD_DATABASE_REFUSAL,
  PRODUCTION_BUILD_PHASE,
  assertNotProductionBuildDatabase,
  db,
  isProductionBuildPhase,
  pool,
} from './index'

const previousPhase = process.env.NEXT_PHASE

afterEach(() => {
  if (previousPhase === undefined) delete process.env.NEXT_PHASE
  else process.env.NEXT_PHASE = previousPhase
})

function errorMessages(err: unknown): string[] {
  const messages: string[] = []
  const seen = new Set<unknown>()
  let current: unknown = err
  while (current instanceof Error && !seen.has(current)) {
    seen.add(current)
    messages.push(current.message)
    current = current.cause
  }
  return messages
}

function refusal(err: unknown): boolean {
  assert.ok(errorMessages(err).includes(BUILD_DATABASE_REFUSAL), errorMessages(err).join('\n'))
  return true
}

describe('production build database guard', () => {
  it('success: a phase other than production build may open a connection', () => {
    const serverPhase = { NEXT_PHASE: 'phase-production-server' } as unknown as NodeJS.ProcessEnv
    const devPhase = { NEXT_PHASE: 'phase-development-server' } as unknown as NodeJS.ProcessEnv
    const empty = {} as unknown as NodeJS.ProcessEnv
    assert.equal(isProductionBuildPhase(empty), false)
    assert.equal(isProductionBuildPhase(serverPhase), false)
    assert.doesNotThrow(() => assertNotProductionBuildDatabase(empty))
    assert.doesNotThrow(() => assertNotProductionBuildDatabase(devPhase))
  })

  it('failure: phase-production-build refuses pool.query and db.execute without a client', async () => {
    process.env.NEXT_PHASE = PRODUCTION_BUILD_PHASE
    assert.equal(pool.totalCount, 0)

    await assert.rejects(pool.query('select 1'), refusal)
    await assert.rejects(db.execute(sql`select 1`), refusal)

    assert.equal(pool.totalCount, 0)
    assert.equal(pool.idleCount, 0)
  })
})
