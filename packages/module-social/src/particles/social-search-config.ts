import type { LayoutSlotConfig } from '@/core/modules/types'

export type SocialSearchParticleConfig = {
  heading: string
}

export function defaultSocialSearchConfig(): SocialSearchParticleConfig {
  return {
    heading: '',
  }
}

export function readSocialSearchConfig(
  config: LayoutSlotConfig | undefined,
): SocialSearchParticleConfig {
  const c = config ?? {}
  const defaults = defaultSocialSearchConfig()
  return {
    heading: typeof c.heading === 'string' ? c.heading : defaults.heading,
  }
}
