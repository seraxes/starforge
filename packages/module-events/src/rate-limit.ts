/**
 * Events member-write bucket via the shared RateLimiter port.
 * Key: `events-write:${userId}:${clientIp}`.
 */

import { clientIp } from '@/core/security/client-ip'
import {
  getRateLimiter,
  type RateLimitResult,
} from '@/core/security/rate-limit'

export const EVENTS_WRITE_RATE_LIMIT_MAX = 60
export const EVENTS_WRITE_RATE_LIMIT_WINDOW_SEC = 60
export const EVENTS_WRITE_RATE_LIMITED_MESSAGE =
  'Too many actions — wait a moment and try again.'

export async function checkEventsWriteRateLimit(
  userId: string,
  requestHeaders: Headers,
): Promise<RateLimitResult> {
  const uid = userId.trim() || 'anonymous'
  const ip = clientIp(requestHeaders)
  return getRateLimiter().consume(`events-write:${uid}:${ip}`, {
    limit: EVENTS_WRITE_RATE_LIMIT_MAX,
    windowSec: EVENTS_WRITE_RATE_LIMIT_WINDOW_SEC,
  })
}

/** Draft description — per user, tighter than ordinary writes. */
export const EVENTS_AI_DRAFT_RATE_LIMIT_MAX = 8
export const EVENTS_AI_DRAFT_RATE_LIMIT_WINDOW_SEC = 600
export const EVENTS_AI_DRAFT_RATE_LIMITED_MESSAGE =
  'Too many draft requests — wait a moment and try again.'

export async function checkEventsAiDraftRateLimit(
  userId: string,
): Promise<RateLimitResult> {
  const uid = userId.trim() || 'anonymous'
  return getRateLimiter().consume(`events-ai-draft:${uid}`, {
    limit: EVENTS_AI_DRAFT_RATE_LIMIT_MAX,
    windowSec: EVENTS_AI_DRAFT_RATE_LIMIT_WINDOW_SEC,
  })
}
