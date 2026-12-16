import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * product:notifications — in-app bell. Email stays Email Manager.
 */
export default defineStarforgeModule({
  id: 'product:notifications',
  kind: 'product',
  layer: 'advanced',
  label: 'Notifications',
  description: 'In-app bell and per-kind channel preferences. Email stays in Email Manager.',
  version: '0.1.0',
  defaultEnabled: false,
  requires: ['product:social'],
  doors: [
    { id: 'notifications-api', importPath: '@/modules/notifications/api' },
    { id: 'notifications-api-server', importPath: '@/modules/notifications/api.server' },
  ],
  db: { schema: 'src/modules/notifications/schema.ts' },
})
