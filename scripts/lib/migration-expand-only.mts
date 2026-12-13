/**
 * Expand-only gate for migration SQL a pack apply would newly run.
 *
 * Drizzle applies journal entries whose `when` is greater than the latest
 * `drizzle.__drizzle_migrations.created_at`. Those files are the ones
 * `db:migrate` would introduce. Already-applied files are left alone.
 *
 * Refuses DROP TABLE, DROP COLUMN, RENAME, TRUNCATE, and column type changes.
 * An `-- approved:destructive` line does not bypass this path.
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { Client } from 'pg'

export type ExpandOnlyKind =
  | 'drop-table'
  | 'drop-column'
  | 'rename'
  | 'truncate'
  | 'column-type'

export type JournalMigration = {
  tag: string
  when: number
  sql: string
}

export type ExpandOnlyViolation = {
  tag: string
  kind: ExpandOnlyKind
}

const KIND_LABEL: Record<ExpandOnlyKind, string> = {
  'drop-table': 'DROP TABLE',
  'drop-column': 'DROP COLUMN',
  rename: 'RENAME',
  truncate: 'TRUNCATE',
  'column-type': 'column type change',
}

const COLUMN_TYPE_CHANGE =
  /\bALTER\s+(?:COLUMN\s+)?(?:"[^"]+"|[A-Za-z_][\w$]*)\s+(?:SET\s+DATA\s+TYPE|TYPE)\b/i

type JournalFile = {
  entries?: Array<{ tag?: string; when?: number }>
}

function stripSqlComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ')
}

export function expandOnlyKinds(sql: string): ExpandOnlyKind[] {
  const body = stripSqlComments(sql)
  const kinds: ExpandOnlyKind[] = []
  if (/\bDROP\s+TABLE\b/i.test(body)) kinds.push('drop-table')
  if (/\bDROP\s+COLUMN\b/i.test(body)) kinds.push('drop-column')
  if (/\bRENAME\b/i.test(body)) kinds.push('rename')
  if (/\bTRUNCATE\b/i.test(body)) kinds.push('truncate')
  if (COLUMN_TYPE_CHANGE.test(body)) kinds.push('column-type')
  return kinds
}

/** Journal entries `db:migrate` would apply. `null` means none are applied yet. */
export function migrationsNewerThanApplied(
  migrations: readonly JournalMigration[],
  lastAppliedCreatedAt: number | null,
): JournalMigration[] {
  if (lastAppliedCreatedAt == null || !Number.isFinite(lastAppliedCreatedAt)) {
    return [...migrations]
  }
  return migrations.filter((migration) => lastAppliedCreatedAt < migration.when)
}

export function expandOnlyViolations(
  migrations: readonly JournalMigration[],
  lastAppliedCreatedAt: number | null,
): ExpandOnlyViolation[] {
  const violations: ExpandOnlyViolation[] = []
  for (const migration of migrationsNewerThanApplied(migrations, lastAppliedCreatedAt)) {
    for (const kind of expandOnlyKinds(migration.sql)) {
      violations.push({ tag: migration.tag, kind })
    }
  }
  return violations
}

export function formatExpandOnlyRefusal(violations: readonly ExpandOnlyViolation[]): string {
  const lines = violations.map(
    (violation) => `- ${violation.tag}.sql: ${KIND_LABEL[violation.kind]}`,
  )
  return `Pack apply refused migration SQL that is not expand-only:\n${lines.join('\n')}`
}

export function assertExpandOnlyMigrations(
  migrations: readonly JournalMigration[],
  lastAppliedCreatedAt: number | null,
): void {
  const violations = expandOnlyViolations(migrations, lastAppliedCreatedAt)
  if (violations.length > 0) {
    throw new Error(formatExpandOnlyRefusal(violations))
  }
}

export async function loadJournalMigrations(rootDir: string): Promise<JournalMigration[]> {
  const dir = path.join(rootDir, 'src', 'core', 'db', 'migrations')
  const journal = JSON.parse(
    await readFile(path.join(dir, 'meta', '_journal.json'), 'utf8'),
  ) as JournalFile
  const migrations: JournalMigration[] = []
  for (const entry of journal.entries ?? []) {
    const tag = entry.tag?.trim()
    if (!tag || typeof entry.when !== 'number') {
      throw new Error('Pack apply refused db:migrate: journal entry is missing tag or when')
    }
    const sql = await readFile(path.join(dir, `${tag}.sql`), 'utf8')
    migrations.push({ tag, when: entry.when, sql })
  }
  return migrations
}

/** Latest applied Drizzle `created_at`, or null when the migrations table is absent. */
export async function readLastAppliedMigrationCreatedAt(
  connectionString: string,
): Promise<number | null> {
  const client = new Client({ connectionString })
  await client.connect()
  try {
    const rel = await client.query<{ rel: string | null }>(
      `SELECT to_regclass('drizzle.__drizzle_migrations') AS rel`,
    )
    if (!rel.rows[0]?.rel) return null
    const row = await client.query<{ created_at: string | number | null }>(
      `SELECT created_at FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 1`,
    )
    const raw = row.rows[0]?.created_at
    if (raw == null) return null
    const value = Number(raw)
    return Number.isFinite(value) ? value : null
  } finally {
    await client.end()
  }
}

export async function assertPackApplyMigrationsExpandOnly(opts: {
  rootDir: string
  connectionString: string
}): Promise<void> {
  let lastAppliedCreatedAt: number | null
  try {
    lastAppliedCreatedAt = await readLastAppliedMigrationCreatedAt(opts.connectionString)
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    throw new Error(
      `Pack apply refused db:migrate: could not read applied migrations (${detail})`,
    )
  }
  const migrations = await loadJournalMigrations(opts.rootDir)
  assertExpandOnlyMigrations(migrations, lastAppliedCreatedAt)
}
