/**
 * Shared Social write check for ban, blocked words, and optional length.
 * Create and edit call this. Delete, leave, and unblock do not.
 */

import { isSocialBanned } from './interact'

export type SocialWriteRefuseReason = 'banned' | 'blocked_word' | 'too_long'

export function decideSocialWriteCheck(opts: {
  actorBannedAt?: Date | null
  body?: string
  blockedWords?: readonly string[]
  lengthLimit: number
}): { ok: true } | { ok: false; reason: SocialWriteRefuseReason }
export function decideSocialWriteCheck(opts?: {
  actorBannedAt?: Date | null
  body?: string
  blockedWords?: readonly string[]
  lengthLimit?: number
}): { ok: true } | { ok: false; reason: 'banned' | 'blocked_word' }
export function decideSocialWriteCheck(opts?: {
  actorBannedAt?: Date | null
  body?: string
  blockedWords?: readonly string[]
  lengthLimit?: number
}): { ok: true } | { ok: false; reason: SocialWriteRefuseReason } {
  if (isSocialBanned(opts?.actorBannedAt ?? null)) {
    return { ok: false, reason: 'banned' }
  }

  const body = opts?.body ?? ''
  if (
    typeof opts?.lengthLimit === 'number' &&
    Number.isInteger(opts.lengthLimit) &&
    opts.lengthLimit > 0 &&
    body.length > opts.lengthLimit
  ) {
    return { ok: false, reason: 'too_long' }
  }

  if (opts?.blockedWords?.length) {
    const hay = body.toLowerCase()
    for (const word of opts.blockedWords) {
      const needle = word.trim().toLowerCase()
      if (needle && hay.includes(needle)) {
        return { ok: false, reason: 'blocked_word' }
      }
    }
  }

  return { ok: true }
}
