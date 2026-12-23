/**
 * SQL cursor for Social lists that page with createdAt desc, id desc.
 * Same pair as the home feed `before` / `beforeId` query.
 */

import 'server-only'

import { and, eq, lt, or, type AnyColumn, type SQL } from 'drizzle-orm'

import type { HomeFeedCursor } from './feed'

export function usableFeedCursor(
  cursor: HomeFeedCursor | null | undefined,
): HomeFeedCursor | null {
  if (!cursor) return null
  const id = cursor.id.trim()
  if (!id || Number.isNaN(cursor.createdAt.getTime())) return null
  return { createdAt: cursor.createdAt, id }
}

/** Rows strictly older than the cursor in createdAt desc, id desc. */
export function createdAtIdCursorSql(
  createdAtCol: AnyColumn,
  idCol: AnyColumn,
  cursor: HomeFeedCursor | null | undefined,
): SQL | undefined {
  const usable = usableFeedCursor(cursor)
  if (!usable) return undefined
  return or(
    lt(createdAtCol, usable.createdAt),
    and(eq(createdAtCol, usable.createdAt), lt(idCol, usable.id)),
  )
}
