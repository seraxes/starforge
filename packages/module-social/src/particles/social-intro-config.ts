import type { LayoutSlotConfig } from '@/core/modules/types'

export type SocialIntroParticleConfig = {
  heading: string
}

export function defaultSocialIntroConfig(): SocialIntroParticleConfig {
  return {
    heading: '',
  }
}

export function readSocialIntroConfig(
  config: LayoutSlotConfig | undefined,
): SocialIntroParticleConfig {
  const c = config ?? {}
  const defaults = defaultSocialIntroConfig()
  return {
    heading: typeof c.heading === 'string' ? c.heading : defaults.heading,
  }
}
