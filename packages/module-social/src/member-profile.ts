import { pathnameWithoutLocale } from '@/core/i18n/path'

import { isReservedFeedHandle } from './posts'

/**
 * Social nav view href for the member stream.
 * Page key for `/feed/[handle]` and `/feed/u/[handle]`. Not a public menu link.
 */
export const SOCIAL_MEMBER_LAYOUT_HREF = '/feed/[handle]'

/**
 * Handle the member page would load for this pathname, or null.
 * Matches `loadMember` on `/feed/[handle]` and `/feed/u/[handle]`.
 */
export function memberHandleFromPathname(
  pathname: string | null | undefined,
): string | null {
  if (pathname == null) return null
  const trimmed = String(pathname).trim()
  if (!trimmed) return null

  const path = pathnameWithoutLocale(trimmed)
  const segments = path.split('/').filter(Boolean)
  if (segments[0] !== 'feed') return null

  if (segments.length === 2) {
    const handle = decodeHandle(segments[1])
    if (!handle || isReservedFeedHandle(handle)) return null
    return handle
  }

  if (segments.length === 3 && segments[1] === 'u') {
    const handle = decodeHandle(segments[2])
    if (!handle || !isReservedFeedHandle(handle)) return null
    return handle
  }

  return null
}

/** True unless `showMemberProfileOnPage` is explicitly false. Missing → true. */
export function memberPageShowsProfile(
  settings: { showMemberProfileOnPage?: boolean | null } | null | undefined,
): boolean {
  return settings?.showMemberProfileOnPage !== false
}

type MemberComposerSwitches = {
  allowText?: boolean | null
  allowMedia?: boolean | null
  allowLink?: boolean | null
  allowPoll?: boolean | null
  allowCheckin?: boolean | null
  allowChallenge?: boolean | null
}

/**
 * Member-page composer: signed-in owner only, and only when a composer
 * pack switch is on. Guests, visitors, and another member’s page stay off.
 */
export function memberPageShowsComposer(args: {
  sessionUserId?: string | null
  ownerUserId: string
  settings?: MemberComposerSwitches | null
}): boolean {
  const session = (args.sessionUserId ?? '').trim()
  const owner = args.ownerUserId.trim()
  if (!session || !owner || session !== owner) return false
  const settings = args.settings
  if (!settings) return false
  return Boolean(
    settings.allowText ||
      settings.allowMedia ||
      settings.allowLink ||
      settings.allowPoll ||
      settings.allowCheckin ||
      settings.allowChallenge,
  )
}

function decodeHandle(raw: string | undefined): string {
  if (!raw) return ''
  try {
    return decodeURIComponent(raw).trim()
  } catch {
    return raw.trim()
  }
}
