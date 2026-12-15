import type { LayoutSlotConfig } from '@/core/modules/types'

export type SocialEntityHeaderParticleConfig = {
  heading: string
}

export function defaultSocialEntityHeaderConfig(): SocialEntityHeaderParticleConfig {
  return {
    heading: '',
  }
}

export function readSocialEntityHeaderConfig(
  config: LayoutSlotConfig | undefined,
): SocialEntityHeaderParticleConfig {
  const c = config ?? {}
  const defaults = defaultSocialEntityHeaderConfig()
  return {
    heading: typeof c.heading === 'string' ? c.heading : defaults.heading,
  }
}
