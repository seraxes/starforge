/**
 * Optional-pack alters must not fail core migrate when the table was never
 * created. Success: the real journal is guarded. Failure: an unguarded ALTER
 * of a missing table is reported.
 */
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  findUnguardedAbsentTableUses,
  migrationSqlHasCr,
  normalizeMigrationSqlEol,
  normalizeMigrationSqlTree,
} from './lib/migration-optional-alter.mts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FIXTURE_ROOTS: string[] = []

after(async () => {
  await Promise.all(FIXTURE_ROOTS.map((dir) => rm(dir, { recursive: true, force: true })))
})

async function loadJournalSql(): Promise<Array<{ file: string; sql: string }>> {
  const dir = path.join(ROOT, 'src', 'core', 'db', 'migrations')
  const journal = JSON.parse(await readFile(path.join(dir, 'meta', '_journal.json'), 'utf8')) as {
    entries?: Array<{ tag?: string }>
  }
  const files: Array<{ file: string; sql: string }> = []
  for (const entry of journal.entries ?? []) {
    if (!entry.tag) continue
    const file = `${entry.tag}.sql`
    files.push({ file, sql: await readFile(path.join(dir, file), 'utf8') })
  }
  return files
}

describe('migration optional alters', () => {
  it('success: journal alters of never-created tables are guarded', async () => {
    const issues = findUnguardedAbsentTableUses(await loadJournalSql())
    assert.deepEqual(issues, [])
  })

  it('success: a to_regclass guard is safe when the table was not created', () => {
    const issues = findUnguardedAbsentTableUses([
      {
        file: '0001_guarded.sql',
        sql: `DO $$ BEGIN
  IF to_regclass('public.sf_social_stories') IS NOT NULL THEN
    ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "layers" jsonb DEFAULT '[]'::jsonb NOT NULL;
  END IF;
END $$;
`,
      },
    ])
    assert.deepEqual(issues, [])
  })

  it('failure: an unguarded ALTER of a table with no CREATE is reported', () => {
    const issues = findUnguardedAbsentTableUses([
      {
        file: '0001_create.sql',
        sql: 'CREATE TABLE IF NOT EXISTS "sf_social_post_hides" ("id" text PRIMARY KEY);\n',
      },
      {
        file: '0002_alter.sql',
        sql: 'ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "layers" jsonb DEFAULT \'[]\'::jsonb NOT NULL;\n',
      },
    ])
    assert.deepEqual(issues, [{ file: '0002_alter.sql', table: 'sf_social_stories' }])
  })

  it('success: CREATE in an earlier file makes the later ALTER safe', () => {
    const issues = findUnguardedAbsentTableUses([
      {
        file: '0001_create.sql',
        sql: 'CREATE TABLE IF NOT EXISTS "sf_social_stories" ("id" text PRIMARY KEY);\n',
      },
      {
        file: '0002_alter.sql',
        sql: 'ALTER TABLE "sf_social_stories" ADD COLUMN IF NOT EXISTS "layers" jsonb NOT NULL;\n',
      },
    ])
    assert.deepEqual(issues, [])
  })
})

describe('shipped migration line endings', () => {
  it('success: CRLF migration SQL normalizes to LF', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'sf-migration-eol-'))
    FIXTURE_ROOTS.push(dir)
    const sql = '-- story layers\r\nALTER TABLE "sf_social_stories" ADD COLUMN "layers" jsonb;\r\n'
    await writeFile(path.join(dir, '0086_social_story_layers.sql'), sql)
    assert.equal(migrationSqlHasCr(sql), true)
    const rewritten = normalizeMigrationSqlTree(dir)
    assert.deepEqual(rewritten, ['0086_social_story_layers.sql'])
    const next = await readFile(path.join(dir, '0086_social_story_layers.sql'), 'utf8')
    assert.equal(migrationSqlHasCr(next), false)
    assert.equal(next, normalizeMigrationSqlEol(sql))
    assert.ok(next.includes('ALTER TABLE "sf_social_stories"'))
  })

  it('failure: a file that still contains CR is not safe to ship', () => {
    const sql = 'ALTER TABLE "sf_social_stories" ADD COLUMN "layers" jsonb;\r\n'
    assert.equal(migrationSqlHasCr(sql), true)
    assert.equal(migrationSqlHasCr(normalizeMigrationSqlEol(sql)), false)
  })
})
