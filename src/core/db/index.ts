import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool, type PoolClient } from 'pg'

import * as schema from './schema'

/** Next sets this for `next build` / `npm run build`. */
export const PRODUCTION_BUILD_PHASE = 'phase-production-build'

export const BUILD_DATABASE_REFUSAL =
  'npm run build must not open a database connection (NEXT_PHASE=phase-production-build).'

const BUILD_GUARD = Symbol.for('starforge.productionBuildDbGuard')

let loggedBuildRefusal = false

function productionBuildRefusal(): Error {
  if (!loggedBuildRefusal) {
    loggedBuildRefusal = true
    console.error(BUILD_DATABASE_REFUSAL)
  }
  return new Error(BUILD_DATABASE_REFUSAL)
}

export function isProductionBuildPhase(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NEXT_PHASE === PRODUCTION_BUILD_PHASE
}

/**
 * Throws when a connection would be opened during `npm run build`.
 * Pool construction does not connect; `pool.connect` / `pool.query` do.
 */
export function assertNotProductionBuildDatabase(env: NodeJS.ProcessEnv = process.env): void {
  if (isProductionBuildPhase(env)) {
    throw new Error(BUILD_DATABASE_REFUSAL)
  }
}

function installProductionBuildGuard(pool: Pool): Pool {
  const marked = pool as Pool & { [BUILD_GUARD]?: true }
  if (marked[BUILD_GUARD]) return pool
  marked[BUILD_GUARD] = true

  const connect = pool.connect.bind(pool)
  pool.connect = ((
    callback?: (
      err: Error | undefined,
      client: PoolClient | undefined,
      done: (release?: unknown) => void,
    ) => void,
  ) => {
    if (isProductionBuildPhase()) {
      const err = productionBuildRefusal()
      if (typeof callback === 'function') {
        callback(err, undefined, () => {})
        return undefined
      }
      return Promise.reject(err)
    }
    return connect(callback as never)
  }) as Pool['connect']

  return pool
}

const connectionString =
  process.env.DATABASE_URL || 'postgresql://starforge:starforge@127.0.0.1:5432/starforge'

const globalForDb = globalThis as unknown as {
  starforgePool?: Pool
}

const pool = installProductionBuildGuard(
  globalForDb.starforgePool ??
    new Pool({
      connectionString,
    }),
)

if (process.env.NODE_ENV !== 'production') {
  globalForDb.starforgePool = pool
}

/** Drizzle client for Starforge core tables (public schema). */
export const db = drizzle(pool, { schema })

export { pool }
export * from './schema'
