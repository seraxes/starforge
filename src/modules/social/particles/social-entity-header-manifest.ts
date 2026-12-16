import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * social-entity-header particle — requires product:social.
 * Cover, avatar (pages), name, and menus for the current page or group wall.
 * Do not reuse the builtin particle id `social` (footer links).
 */
export default defineStarforgeModule({
  id: 'social-entity-header',
  kind: 'particle',
  layer: 'advanced',
  label: 'Page and group header',
  description:
    'Cover, avatar, and menus for the current page or group URL. Needs product:social. The wall stays on the page.',
  version: '0.1.0',
  defaultEnabled: true,
  importPath: '@/modules/social/particles/social-entity-header-module',
  exportName: 'socialEntityHeaderModule',
  requires: ['product:social'],
  navViews: [
    { key: 'group', label: 'Group', href: '/feed/g/[slug]' },
    { key: 'page', label: 'Page', href: '/feed/p/[slug]' },
  ],
  editorImportPath: '@/modules/social/admin/social-entity-header-particle-editor',
  editorExportName: 'SocialEntityHeaderParticleEditor',
})
