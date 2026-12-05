import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * product:resources — R3: handover protocol through Documents (optional).
 * defaultEnabled: false. Plan: docs/project-context/docs/company-pack-plan.md
 * Replaces warehouse. Do not scaffold product:warehouse.
 */
export default defineStarforgeModule({
  id: 'product:resources',
  kind: 'product',
  layer: 'advanced',
  label: 'Resources',
  description:
    'Who holds what: types, individual items, depot keys, person issue/return, and optional handover protocol. Default off until a site turns it on.',
  version: '0.3.0',
  defaultEnabled: false,
  requires: ['product:media'],
  optionalRequires: ['product:fleet', 'product:documents'],
  navViews: [
    { key: 'admin', label: 'Resources', href: '/admin/resources/types' },
    { key: 'items', label: 'My items', href: '/account/items' },
  ],
  admin: {
    navGroup: {
      id: 'resources',
      label: 'Resources',
      href: '/admin/resources/types',
      expandable: true,
      order: 60,
    },
    nav: [
      {
        group: 'resources',
        label: 'Types',
        href: '/admin/resources/types',
        order: 10,
        area: 'resources',
        exact: true,
      },
      {
        group: 'resources',
        label: 'Items',
        href: '/admin/resources/items',
        order: 20,
        area: 'resources',
        exact: true,
      },
      {
        group: 'resources',
        label: 'Depots',
        href: '/admin/resources/depots',
        order: 30,
        area: 'resources',
        exact: true,
      },
    ],
    areas: [{ key: 'resources', label: 'Resources' }],
    routes: [
      {
        path: 'resources/types',
        pageImportPath: '@/modules/resources/admin/ResourcesTypesPage',
        pageExportName: 'default',
      },
      {
        path: 'resources/items',
        pageImportPath: '@/modules/resources/admin/ResourcesItemsPage',
        pageExportName: 'default',
      },
      {
        path: 'resources/depots',
        pageImportPath: '@/modules/resources/admin/ResourcesDepotsPage',
        pageExportName: 'default',
      },
    ],
  },
  doors: [{ id: 'resources-api', importPath: '@/modules/resources/api.server' }],
  styles: ['@/modules/resources/resources.css'],
  publicRoutes: [
    {
      path: 'account/items',
      pageImportPath: '@/modules/resources/public/AccountItemsPage',
      reexport: ['metadata'],
    },
  ],
  db: { schema: 'src/modules/resources/schema.ts' },
})
