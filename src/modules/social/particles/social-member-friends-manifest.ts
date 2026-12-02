import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * social-member-friends particle — requires product:social.
 * Accepted friends for the current `/feed` URL member.
 * Does not replace `social-friends` (viewer’s own list).
 */
export default defineStarforgeModule({
  id: 'social-member-friends',
  kind: 'particle',
  layer: 'advanced',
  label: 'Social member friends',
  description:
    'Accepted friends for the member on the current /feed URL. Needs product:social.',
  version: '0.1.0',
  defaultEnabled: true,
  importPath: '@/modules/social/particles/social-member-friends-module',
  exportName: 'socialMemberFriendsModule',
  requires: ['product:social'],
  navViews: [
    { key: 'feed', label: 'Social', href: '/feed' },
    { key: 'people', label: 'People', href: '/feed/people' },
  ],
  editorImportPath: '@/modules/social/admin/social-particle-editors',
  editorExportName: 'SocialMemberFriendsParticleEditor',
})
