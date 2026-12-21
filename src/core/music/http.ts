/**
 * Shared MusicCatalogPort HTTP helper. Callers pass fetch so tests stay offline.
 */

import type { MusicFetch } from './types'

export const MUSIC_HTTP_TIMEOUT_MS = 10_000

export async function musicHttpJson(
  fetchImpl: MusicFetch,
  url: string,
  headers: Record<string, string>,
): Promise<{ ok: true; status: number; body: unknown } | { ok: false; error: string }> {
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(MUSIC_HTTP_TIMEOUT_MS),
    })
    const text = await response.text()
    let body: unknown = null
    if (text) {
      try {
        body = JSON.parse(text) as unknown
      } catch {
        return { ok: false, error: 'Vendor returned invalid JSON.' }
      }
    }
    if (!response.ok) {
      return {
        ok: false,
        error: `Vendor request failed (${response.status}).`,
      }
    }
    return { ok: true, status: response.status, body }
  } catch {
    return { ok: false, error: 'Vendor request failed.' }
  }
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

export function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function asFiniteNumber(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}
