import { z } from 'zod'

import { defaultMenuConfig, normalizeMenuOrientation } from '../config'

export const menuParticleConfigSchema = z
  .object({
    menuId: z.string().optional(),
    ariaLabel: z.string().optional(),
    orientation: z.string().optional(),
  })
  .transform((raw) => {
    const menuIdRaw = typeof raw.menuId === 'string' ? raw.menuId.trim() : ''
    return {
      menuId: menuIdRaw === 'primary' ? '' : menuIdRaw,
      ariaLabel:
        typeof raw.ariaLabel === 'string' && raw.ariaLabel.trim()
          ? raw.ariaLabel.trim()
          : 'Primary',
      orientation: normalizeMenuOrientation(raw.orientation),
    }
  })

export function menuParticleDefaults() {
  return { ...defaultMenuConfig() }
}
