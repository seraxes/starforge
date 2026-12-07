/**
 * Core migrate applies every journal file in order (`db:core:migrate`).
 * Social base tables were pushed, not created (see 0078). An ALTER or index
 * on a table no earlier migration creates must sit inside a to_regclass
 * guard. Otherwise a fresh database stops and later migrations never run.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export type AbsentTableUse = {
  file: string
  table: string
}

const GUARDED_DO = /DO\s+\$\$[\s\S]*?END\s+\$\$\s*;?/gi

const CREATE_TABLE = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"([^"]+)"/gi

const USE_TABLE =
  /ALTER\s+TABLE\s+(?:(?:ONLY|IF\s+EXISTS)\s+)?"([^"]+)"|CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"[^"]+"\s+)?ON\s+"([^"]+)"/gi

function stripLineComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, ' ')
}

function withoutGuardedBlocks(sql: string): string {
  return sql.replace(GUARDED_DO, (block) => (/to_regclass\s*\(/i.test(block) ? '' : block))
}

export function findUnguardedAbsentTableUses(
  files: Array<{ file: string; sql: string }>,
): AbsentTableUse[] {
  const created = new Set<string>()
  const issues: AbsentTableUse[] = []
  for (const entry of files) {
    const sql = stripLineComments(withoutGuardedBlocks(entry.sql))
    const events: Array<{ index: number; kind: 'create' | 'use'; table: string }> = []
    for (const match of sql.matchAll(CREATE_TABLE)) {
      if (match[1] && match.index !== undefined) {
        events.push({ index: match.index, kind: 'create', table: match[1] })
      }
    }
    for (const match of sql.matchAll(USE_TABLE)) {
      const table = match[1] || match[2]
      if (table && match.index !== undefined) {
        events.push({ index: match.index, kind: 'use', table })
      }
    }
    events.sort((a, b) => a.index - b.index)
    for (const event of events) {
      if (event.kind === 'create') {
        created.add(event.table)
        continue
      }
      if (!created.has(event.table)) {
        issues.push({ file: entry.file, table: event.table })
      }
    }
  }
  return issues
}

/** Ship migration SQL with LF. Postgres was receiving CRLF from the Windows tree. */
export function normalizeMigrationSqlEol(sql: string): string {
  return sql.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

export function migrationSqlHasCr(sql: string): boolean {
  return sql.includes('\r')
}

/** Rewrite `*.sql` in a migrations directory to LF. Returns the files changed. */
export function normalizeMigrationSqlTree(dir: string): string[] {
  const rewritten: string[] = []
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return rewritten
  }
  for (const name of names) {
    if (!name.endsWith('.sql')) continue
    const filePath = path.join(dir, name)
    const sql = readFileSync(filePath, 'utf8')
    if (!migrationSqlHasCr(sql)) continue
    writeFileSync(filePath, normalizeMigrationSqlEol(sql), 'utf8')
    rewritten.push(name)
  }
  return rewritten
}
