/**
 * Load Company home rows through pack doors.
 * Missing export, thrown call, or `{ ok: false, reason: 'disabled' }` → that
 * pack contributes nothing; other packs still render.
 */

import type { AccessViewer } from '@/core/acl/types'

import { COMPANY_HOME_DOOR_IDS, type CompanyHomeRow } from './types'

export type CompanyHomeDoorLoader = (
  id: string,
) => Promise<Record<string, unknown> | null>

export type LoadCompanyHomeRowsInput = {
  viewer: Pick<AccessViewer, 'isAppAdmin' | 'isRegistered' | 'userId' | 'groupIds'>
  now?: Date
  loadDoor: CompanyHomeDoorLoader
}

function asRowList(value: unknown): CompanyHomeRow[] {
  if (!Array.isArray(value)) return []
  const rows: CompanyHomeRow[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as Partial<CompanyHomeRow>
    const key = String(row.key ?? '').trim()
    const label = String(row.label ?? '').trim()
    const href = String(row.href ?? '').trim()
    const count = typeof row.count === 'number' && Number.isFinite(row.count) ? row.count : 0
    const tone = row.tone === 'warning' ? 'warning' : 'default'
    if (!key || !label || !href) continue
    rows.push({ key, label, count, href, tone })
  }
  return rows
}

/**
 * Call each Company home door. Soft-fail per door so one broken pack cannot
 * blank the page.
 */
export async function loadCompanyHomeRows(
  input: LoadCompanyHomeRowsInput,
): Promise<CompanyHomeRow[]> {
  const now = input.now ?? new Date()
  const out: CompanyHomeRow[] = []

  for (const doorId of COMPANY_HOME_DOOR_IDS) {
    try {
      const door = await input.loadDoor(doorId)
      if (!door || typeof door.getHomeSummary !== 'function') continue
      const result = await (
        door.getHomeSummary as (
          viewer: LoadCompanyHomeRowsInput['viewer'],
          now: Date,
        ) => Promise<unknown>
      )(input.viewer, now)
      if (!result || typeof result !== 'object') continue
      const bag = result as { ok?: unknown; reason?: unknown; value?: unknown }
      if (bag.ok === false) continue
      if (bag.ok === true) {
        out.push(...asRowList(bag.value))
        continue
      }
      // Bare row array (defensive).
      out.push(...asRowList(result))
    } catch (error) {
      console.error(`[company-home] door ${doorId} failed`, error)
    }
  }

  return out
}
