import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * social-intro particle — requires product:social.
 * Personal info (Details / about / links) for the current `/feed` URL.
 * Do not reuse the builtin particle id `social` (footer links).
 */
export default defineStarforgeModule({
  id: 'social-intro',
  kind: 'particle',
  layer: 'advanced',
  label: 'Social intro',
  description:
    'Member personal info (Details, about, links) for the current /feed URL. Needs product:social.',
  version: '0.1.0',
  defaultEnabled: true,
  importPath: '@/modules/social/particles/social-intro-module',
  exportName: 'socialIntroModule',
  requires: ['product:social'],
  navViews: [
    { key: 'feed', label: 'Social', href: '/feed' },
    { key: 'people', label: 'People', href: '/feed/people' },
  ],
  editorImportPath: '@/modules/social/admin/social-particle-editors',
  editorExportName: 'SocialIntroParticleEditor',
})
