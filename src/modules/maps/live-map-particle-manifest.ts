import { defineStarforgeModule } from '@/core/modules/define-module'

/** live-map particle — Maps live session. */
export default defineStarforgeModule({
  id: 'live-map',
  kind: 'particle',
  layer: 'base',
  label: 'Live map',
  description:
    'Maps live session (roster teams). Needs Maps. Join shares GPS with same team only.',
  version: '0.1.1',
  defaultEnabled: true,
  importPath: '@/modules/maps/live-map-module',
  exportName: 'liveMapModule',
  requires: ['product:maps'],
  navViews: [{ key: 'admin', label: 'Maps admin', href: '/admin/maps' }],
})
