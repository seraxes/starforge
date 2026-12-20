/**
 * Mark member uploads in a private context as private objects.
 * Rewrites stored URLs to site-relative `/api/media/file/…` and, on S3,
 * sets the object ACL to private. Safe to run more than once.
 */

import 'server-only'

import { sql } from 'drizzle-orm'

import { db } from '@/core/db'

import type { MediaSizesJson } from './media-record'
import { PRIVATE_MEMBER_MEDIA_CONTEXTS } from './privacy'
import { getMediaStorage } from './storage'
import { mediaPublicFileUrl } from './storage-key'

type AssetRow = {
  id: string
  path: string | null
  url: string | null
  sizes: unknown
  private: boolean | null
}

function asSizes(value: unknown): MediaSizesJson | null {
  if (!value || typeof value !== 'object') return null
  return value as MediaSizesJson
}

function privateUrl(key: string | null | undefined): string | null {
  const safe = (key || '').trim()
  if (!safe) return null
  return mediaPublicFileUrl(safe)
}

/** Privatize every asset owned in a private member context. */
export async function privatizePrivateMemberMedia(): Promise<{ updated: number }> {
  const contexts = PRIVATE_MEMBER_MEDIA_CONTEXTS.map((context) => sql`${context}`)
  const rows = (
    (await db.execute(sql`
      SELECT a.id, a.path, a.url, a.sizes, a.private
      FROM sf_media_assets a
      WHERE EXISTS (
        SELECT 1 FROM sf_media_owners o
        WHERE o.media_id = a.id
          AND o.context IN (${sql.join(contexts, sql`, `)})
      )
    `)) as { rows: AssetRow[] }
  ).rows

  const storage = getMediaStorage()
  let updated = 0
  for (const row of rows) {
    const keys = [row.path]
    const sizes = asSizes(row.sizes)
    const nextSizes: MediaSizesJson | null = sizes ? { ...sizes } : null
    if (nextSizes) {
      for (const name of ['thumbnail', 'card', 'large'] as const) {
        const entry = nextSizes[name]
        if (!entry) continue
        const key = (entry.path || entry.filename || '').trim()
        if (key) keys.push(key)
        const url = privateUrl(key)
        if (url) nextSizes[name] = { ...entry, url }
      }
    }
    for (const key of keys) {
      const safe = (key || '').trim()
      if (!safe) continue
      try {
        await storage.setVisibility(safe, 'private')
      } catch (error) {
        console.error('[media] privatize chat object failed', safe, error)
      }
    }
    const url = privateUrl(row.path) || row.url
    await db.execute(sql`
      UPDATE sf_media_assets
      SET private = true,
          url = ${url},
          sizes = ${nextSizes ? JSON.stringify(nextSizes) : null}::jsonb,
          updated_at = now()
      WHERE id = ${row.id}
    `)
    updated += 1
  }
  return { updated }
}
