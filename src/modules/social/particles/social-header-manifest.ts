import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * social-header particle — requires product:social.
 * Cover, identity, follow, and member menu for the current `/feed` URL.
 * Do not reuse the builtin particle id `social` (footer links).
 */
export default defineStarforgeModule({
  id: 'social-header',
  kind: 'particle',
  layer: 'advanced',
  label: 'Social header',
  description:
    'Member header (cover, name, follow, menu) for the current /feed URL. Needs product:social. Stream stays on the member page.',
  version: '0.1.0',
  defaultEnabled: true,
  importPath: '@/modules/social/particles/social-header-module',
  exportName: 'socialHeaderModule',
  requires: ['product:social'],
  navViews: [
    { key: 'feed', label: 'Social', href: '/feed' },
    { key: 'people', label: 'People', href: '/feed/people' },
  ],
  editorImportPath: '@/modules/social/admin/social-particle-editors',
  editorExportName: 'SocialHeaderParticleEditor',
})
