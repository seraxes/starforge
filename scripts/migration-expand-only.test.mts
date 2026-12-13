/**
 * Expand-only SQL for migrations a pack apply would newly run.
 * Success: additive SQL and already-applied destructive SQL pass, and the
 * current journal passes. Failure: DROP TABLE, DROP COLUMN, RENAME,
 * TRUNCATE, and column type changes on a not-yet-applied file are refused.
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  assertExpandOnlyMigrations,
  expandOnlyKinds,
  expandOnlyViolations,
  loadJournalMigrations,
  type JournalMigration,
} from './lib/migration-expand-only.mts'
import { PACK_APPLY_MIGRATE_WINDOW } from './lib/pack-apply-migrate-order.mts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function migration(tag: string, when: number, sql: string): JournalMigration {
  return { tag, when, sql }
}

describe('migration expand-only', () => {
  it('success: additive SQL and non-type alters are allowed', () => {
    const sql = `
CREATE TABLE IF NOT EXISTS "sf_example" ("id" text PRIMARY KEY);
ALTER TABLE "sf_example" ADD COLUMN IF NOT EXISTS "layers" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "sf_example" ALTER COLUMN "post_id" DROP NOT NULL;
ALTER TABLE "sf_example" ALTER COLUMN "price_rules" SET DEFAULT '{}'::jsonb;
DROP INDEX IF EXISTS "sf_example_old_idx";
DROP SCHEMA IF EXISTS payload CASCADE;
ALTER TABLE "sf_example" DROP CONSTRAINT IF EXISTS "sf_example_chk";
-- DROP TABLE "sf_example";
-- ALTER TABLE "sf_example" RENAME TO "sf_other";
`
    assert.deepEqual(expandOnlyKinds(sql), [])
  })

  it('success: already-applied destructive SQL is not newly introduced', () => {
    const migrations = [
      migration('0001_old', 10, 'DROP TABLE "sf_old";\n'),
      migration('0002_new', 20, 'ALTER TABLE "sf_example" ADD COLUMN "note" text;\n'),
    ]
    assert.deepEqual(expandOnlyViolations(migrations, 10), [])
  })

  it('success: the current journal is expand-only', async () => {
    const migrations = await loadJournalMigrations(ROOT)
    assert.ok(migrations.length > 0)
    assert.deepEqual(expandOnlyViolations(migrations, null), [])
  })

  it('failure: a newly introduced destructive statement is refused', () => {
    const cases: Array<{ sql: string; kind: string }> = [
      { sql: 'DROP TABLE "sf_example";\n', kind: 'drop-table' },
      { sql: 'DROP TABLE IF EXISTS "sf_example";\n', kind: 'drop-table' },
      { sql: 'ALTER TABLE "sf_example" DROP COLUMN "note";\n', kind: 'drop-column' },
      { sql: 'ALTER TABLE "sf_example" RENAME TO "sf_other";\n', kind: 'rename' },
      { sql: 'ALTER TABLE "sf_example" RENAME COLUMN "note" TO "body";\n', kind: 'rename' },
      { sql: 'ALTER TABLE "sf_example" RENAME "note" TO "body";\n', kind: 'rename' },
      { sql: 'TRUNCATE "sf_example";\n', kind: 'truncate' },
      { sql: 'TRUNCATE TABLE "sf_example";\n', kind: 'truncate' },
      {
        sql: 'ALTER TABLE "sf_example" ALTER COLUMN "note" TYPE text;\n',
        kind: 'column-type',
      },
      {
        sql: 'ALTER TABLE "sf_example"\n  ALTER COLUMN "note" SET DATA TYPE integer USING "note"::integer;\n',
        kind: 'column-type',
      },
      {
        sql: 'ALTER TABLE "sf_example" ALTER "note" TYPE text;\n',
        kind: 'column-type',
      },
      {
        sql: '-- approved:destructive pack needs it\nDROP TABLE "sf_example";\n',
        kind: 'drop-table',
      },
    ]

    for (const entry of cases) {
      const migrations = [migration('0099_new', 30, entry.sql)]
      const violations = expandOnlyViolations(migrations, 10)
      assert.deepEqual(
        violations,
        [{ tag: '0099_new', kind: entry.kind }],
        entry.sql,
      )
      assert.throws(
        () => assertExpandOnlyMigrations(migrations, 10),
        /not expand-only/,
      )
    }
  })
})

describe('pack apply migrate window', () => {
  it('stays in the stopped window after the build', () => {
    assert.equal(PACK_APPLY_MIGRATE_WINDOW, 'after-build-stopped')
  })
})
