import type { LayoutSlotConfig } from '@/core/modules/types'

import {
  parseSocialParticleScopeIds,
  readSocialParticleLimit,
  readSocialParticleShowImages,
  readSocialParticleSource,
  scopeIdsToConfigValue,
  type SocialParticleSource,
} from './social-particle-scope'

/** Inclusive max for groups shown before Show more (editor + read clamp). */
export const SOCIAL_GROUPS_PARTICLE_LIMIT_MAX = 20

/** Fetch ceiling so Show more can reveal the rest of the memberships / directory. */
export const SOCIAL_GROUPS_PARTICLE_FETCH_CAP = 100

export type SocialGroupsParticleConfig = {
  heading: string
  emptyMessage: string
  /** Initially visible count (1–20). Extra rows open via Show more. */
  limit: number
  /** viewer = memberships; groups = scopeIds; all = directory. */
  source: SocialParticleSource
  /** Group ids when source=groups. */
  scopeIds: string[]
  showImages: boolean
}

export function defaultSocialGroupsConfig(): SocialGroupsParticleConfig {
  return {
    heading: 'Groups',
    emptyMessage: 'No groups yet.',
    limit: 5,
    source: 'viewer',
    scopeIds: [],
    showImages: true,
  }
}

export function readSocialGroupsConfig(
  config: LayoutSlotConfig | undefined,
): SocialGroupsParticleConfig {
  const defaults = defaultSocialGroupsConfig()
  return {
    heading: typeof config?.heading === 'string' ? config.heading : defaults.heading,
    emptyMessage:
      typeof config?.emptyMessage === 'string' && config.emptyMessage.trim()
        ? config.emptyMessage.trim()
        : defaults.emptyMessage,
    limit: readSocialParticleLimit(config, defaults.limit, SOCIAL_GROUPS_PARTICLE_LIMIT_MAX),
    source: readSocialParticleSource(config, defaults.source),
    scopeIds: parseSocialParticleScopeIds(config?.scopeIds ?? config?.groupIds),
    showImages: readSocialParticleShowImages(config, defaults.showImages),
  }
}

export function socialGroupsConfigToJson(cfg: SocialGroupsParticleConfig): LayoutSlotConfig {
  return {
    heading: cfg.heading,
    emptyMessage: cfg.emptyMessage,
    limit: cfg.limit,
    source: cfg.source,
    scopeIds: scopeIdsToConfigValue(cfg.scopeIds),
    showImages: cfg.showImages,
  }
}
