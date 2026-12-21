/**
 * HTTP Range parsing for MediaStorage serve.
 * Client-safe: no filesystem, no `server-only`, no db.
 */

import type { MediaByteRangeRequest } from './storage/types'

export type MediaRangeHeaderParse =
  | { kind: 'absent' }
  | { kind: 'ignore' }
  | { kind: 'request'; request: MediaByteRangeRequest }

function safeInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null
  const n = Number(raw)
  if (!Number.isSafeInteger(n)) return null
  return n
}

/**
 * Parse a `Range` header. Missing → absent. Multipart or malformed → ignore
 * (serve the full object). A single `bytes=` spec is a range request.
 */
export function parseMediaRangeHeader(
  header: string | null | undefined,
): MediaRangeHeaderParse {
  const raw = (header ?? '').trim()
  if (!raw) return { kind: 'absent' }
  if (!/^bytes=/i.test(raw)) return { kind: 'ignore' }
  const spec = raw.slice(raw.indexOf('=') + 1).trim()
  if (!spec || spec.includes(',')) return { kind: 'ignore' }

  const suffix = /^-(\d+)$/.exec(spec)
  if (suffix) {
    const n = safeInt(suffix[1] ?? '')
    if (n == null) return { kind: 'ignore' }
    return { kind: 'request', request: { kind: 'suffix', suffix: n } }
  }

  const startEnd = /^(\d+)-(\d+)$/.exec(spec)
  if (startEnd) {
    const start = safeInt(startEnd[1] ?? '')
    const end = safeInt(startEnd[2] ?? '')
    if (start == null || end == null || start > end) return { kind: 'ignore' }
    return { kind: 'request', request: { kind: 'start-end', start, end } }
  }

  const startOpen = /^(\d+)-$/.exec(spec)
  if (startOpen) {
    const start = safeInt(startOpen[1] ?? '')
    if (start == null) return { kind: 'ignore' }
    return { kind: 'request', request: { kind: 'start-open', start } }
  }

  return { kind: 'ignore' }
}

/** Inclusive offsets, or null when the range cannot be satisfied. */
export function resolveMediaByteRange(
  request: MediaByteRangeRequest,
  size: number,
): { start: number; end: number } | null {
  if (!Number.isFinite(size) || size <= 0) return null
  if (request.kind === 'suffix') {
    if (request.suffix <= 0) return null
    const length = Math.min(request.suffix, size)
    return { start: size - length, end: size - 1 }
  }
  if (request.start >= size) return null
  const end =
    request.kind === 'start-end' ? Math.min(request.end, size - 1) : size - 1
  if (end < request.start) return null
  return { start: request.start, end }
}

export function mediaContentRange(start: number, end: number, size: number): string {
  return `bytes ${start}-${end}/${size}`
}

export function mediaUnsatisfiedContentRange(size: number): string {
  return `bytes */${size}`
}

export function s3RangeHeader(request: MediaByteRangeRequest): string {
  if (request.kind === 'suffix') return `bytes=-${request.suffix}`
  if (request.kind === 'start-open') return `bytes=${request.start}-`
  return `bytes=${request.start}-${request.end}`
}

export function parseMediaContentRange(
  value: string | null | undefined,
): { start: number; end: number; size: number } | null {
  const raw = (value ?? '').trim()
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/i.exec(raw)
  if (!match) return null
  const start = safeInt(match[1] ?? '')
  const end = safeInt(match[2] ?? '')
  const size = safeInt(match[3] ?? '')
  if (start == null || end == null || size == null) return null
  if (end < start) return null
  return { start, end, size }
}
