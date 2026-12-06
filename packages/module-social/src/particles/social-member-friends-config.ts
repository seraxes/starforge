import type { LayoutSlotConfig } from '@/core/modules/types'

export type SocialMemberFriendsParticleConfig = {
  heading: string
  emptyMessage: string
  limit: number
}

export function defaultSocialMemberFriendsConfig(): SocialMemberFriendsParticleConfig {
  return {
    heading: '',
    emptyMessage: 'No friends to show.',
    limit: 12,
  }
}

export function readSocialMemberFriendsConfig(
  config: LayoutSlotConfig | undefined,
): SocialMemberFriendsParticleConfig {
  const c = config ?? {}
  const defaults = defaultSocialMemberFriendsConfig()
  const limitRaw = typeof c.limit === 'number' ? c.limit : Number(c.limit)
  const limit =
    Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(Math.floor(limitRaw), 100)
      : defaults.limit
  return {
    heading: typeof c.heading === 'string' ? c.heading : defaults.heading,
    emptyMessage:
      typeof c.emptyMessage === 'string' && c.emptyMessage.trim()
        ? c.emptyMessage.trim()
        : defaults.emptyMessage,
    limit,
  }
}
