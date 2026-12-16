import type { StarforgeModule } from '@/core/modules/types'

const MODULE_SPEC = '@seraxes/module-social/particles/social-entity-header-module'
const EXPORT_NAME = 'socialEntityHeaderModule'

/**
 * Loaded by name so a core update still builds when the pinned Social package
 * does not ship this particle file yet. A missing package export renders nothing.
 */
async function loadPackedModule(): Promise<StarforgeModule | null> {
  try {
    const importer = new Function('spec', 'return import(spec)') as (
      spec: string,
    ) => Promise<Record<string, StarforgeModule | undefined>>
    const mod = await importer(MODULE_SPEC)
    return mod[EXPORT_NAME] ?? null
  } catch {
    return null
  }
}

export const socialEntityHeaderModule: StarforgeModule = {
  id: 'social-entity-header',
  name: 'Page and group header',
  description:
    'Cover, avatar, and menus for the current page or group URL. Needs product:social. The wall stays on the page.',
  defaultWidth: 100,
  render: async (ctx) => {
    const loaded = await loadPackedModule()
    if (!loaded) return null
    return loaded.render(ctx)
  },
}
