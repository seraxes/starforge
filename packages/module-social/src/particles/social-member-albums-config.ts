import type { LayoutSlotConfig } from '@/core/modules/types'

export type SocialMemberAlbumsParticleConfig = {
  heading: string
}

export function defaultSocialMemberAlbumsConfig(): SocialMemberAlbumsParticleConfig {
  return {
    heading: '',
  }
}

export function readSocialMemberAlbumsConfig(
  config: LayoutSlotConfig | undefined,
): SocialMemberAlbumsParticleConfig {
  const c = config ?? {}
  const defaults = defaultSocialMemberAlbumsConfig()
  return {
    heading: typeof c.heading === 'string' ? c.heading : defaults.heading,
  }
}
