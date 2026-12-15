import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * social-search particle — requires product:social.
 * Do not reuse the builtin particle id `social` (footer links).
 */
export default defineStarforgeModule({
  id: 'social-search',
  kind: 'particle',
  layer: 'advanced',
  label: 'Social search',
  description:
    'Search field for people, groups, and posts. Place it in any layout section. Needs product:social. Results stay on /feed.',
  version: '0.1.0',
  defaultEnabled: true,
  importPath: '@/modules/social/particles/social-search-module',
  exportName: 'socialSearchModule',
  requires: ['product:social'],
  navViews: [{ key: 'feed', label: 'Social', href: '/feed' }],
  editorImportPath: '@/modules/social/admin/social-search-particle-editor',
  editorExportName: 'SocialSearchParticleEditor',
})
