import type { LayoutSlotConfig } from '@/core/modules/types'

export type SocialHeaderParticleConfig = {
  heading: string
}

export function defaultSocialHeaderConfig(): SocialHeaderParticleConfig {
  return {
    heading: '',
  }
}

export function readSocialHeaderConfig(
  config: LayoutSlotConfig | undefined,
): SocialHeaderParticleConfig {
  const c = config ?? {}
  const defaults = defaultSocialHeaderConfig()
  return {
    heading: typeof c.heading === 'string' ? c.heading : defaults.heading,
  }
}
