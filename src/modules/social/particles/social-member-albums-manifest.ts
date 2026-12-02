import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * social-member-albums particle — requires product:social.
 * Albums for the current `/feed` URL member.
 * Does not replace `social-albums` (cover-tile particle).
 */
export default defineStarforgeModule({
  id: 'social-member-albums',
  kind: 'particle',
  layer: 'advanced',
  label: 'Social member albums',
  description:
    'Albums for the member on the current /feed URL. Needs product:social.',
  version: '0.1.0',
  defaultEnabled: true,
  importPath: '@/modules/social/particles/social-member-albums-module',
  exportName: 'socialMemberAlbumsModule',
  requires: ['product:social'],
  navViews: [
    { key: 'feed', label: 'Social', href: '/feed' },
    { key: 'people', label: 'People', href: '/feed/people' },
  ],
  editorImportPath: '@/modules/social/admin/social-particle-editors',
  editorExportName: 'SocialMemberAlbumsParticleEditor',
})
