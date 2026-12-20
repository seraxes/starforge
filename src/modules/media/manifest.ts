import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * product:media — required Media library module pack (design M5).
 *
 * Library + Settings admin UI: `src/modules/media/admin/*`
 * Public bind contract: `@/modules/media/api` (`mediaId` + MediaPicker)
 * Ports stay Core: MediaStorage, sharp pipeline, MediaAnalysisPort, resolve helpers
 *
 * Site Settings → Modules shows this row locked on (Logo/Styles/Forms bind mediaId).
 */
export default defineStarforgeModule({
  id: 'product:media',
  kind: 'product',
  layer: 'base',
  label: 'Media library',
  description:
    'Media library on sf_media_*: sharp WebP pipeline, MediaStorage (local or S3), media-tags, member upload ledger, and MediaAnalysisPort hooks. Required — Logo/Styles/Forms bind by mediaId.',
  version: '0.3.1',
  i18n: {
    namespaces: ['product:media'],
  },
  required: true,
  defaultEnabled: true,
  styles: ['@/modules/media/media.css'],
  publicRoutes: [
    {
      path: 'account/media',
      pageImportPath: '@/modules/media/public/AccountMediaPage',
      reexport: ['metadata'],
      dynamic: 'force-dynamic',
    },
  ],
  admin: {
    navGroup: {
      id: 'media',
      label: 'Media',
      href: '/admin/media',
      expandable: true,
      defaultOpen: true,
      order: 60,
    },
    nav: [
      {
        group: 'media',
        label: 'Library',
        href: '/admin/media',
        order: 10,
        area: 'media',
        exact: true,
      },
      {
        group: 'media',
        label: 'Settings',
        href: '/admin/media/settings',
        order: 20,
        area: 'media',
      },
    ],
    areas: [{ key: 'media', label: 'Media library' }],
    /** Codegen writes App Router shims under admin/(modules)/ — no hand Core pages. */
    routes: [
      {
        path: 'media',
        pageImportPath: '@/modules/media/admin/MediaLibraryPage',
        pageExportName: 'default',
      },
      {
        path: 'media/settings',
        pageImportPath: '@/modules/media/admin/MediaSettingsPage',
        pageExportName: 'default',
      },
    ],
    dashboard: [
      {
        id: 'media.counts',
        title: 'Media',
        order: 150,
        size: 'sm',
        // Dashboard ACL and the Media path both use admin.media.
        widgetImportPath: '@/modules/media/dashboard/MediaCountsWidget',
        widgetExportName: 'MediaCountsWidget',
        statsImportPath: '@/modules/media/dashboard/media-stats',
        statsExportName: 'loadMediaCountsStats',
      },
      {
        id: 'media.trend',
        title: 'Media trend',
        order: 160,
        size: 'md',
        // Upload windows from sf_media_assets; soft-fail when library unreachable.
        widgetImportPath: '@/modules/media/dashboard/MediaTrendWidget',
        widgetExportName: 'MediaTrendWidget',
        statsImportPath: '@/modules/media/dashboard/media-trend-stats',
        statsExportName: 'loadMediaTrendStats',
      },
    ],
  },
  navViews: [
    { key: 'admin', label: 'Media library', href: '/admin/media' },
    { key: 'settings', label: 'Media settings', href: '/admin/media/settings' },
  ],
  doors: [{ id: 'media-api-server', importPath: '@/modules/media/api.server' }],
  /** `sf_media_owners` — member upload ownership ledger. */
  db: { schema: 'src/modules/media/schema.ts' },
})
