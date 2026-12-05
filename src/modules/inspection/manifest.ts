import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * product:inspection — I4: listRunsForSubject + getHomeSummary.
 * defaultEnabled: false. Plan: docs/project-context/docs/company-pack-plan.md
 * InspecTra is the site that turns this pack on — not the module id.
 * Do not require Fleet, Onboarding, or Forms. Do not enable in this slice.
 */
export default defineStarforgeModule({
  id: 'product:inspection',
  kind: 'product',
  layer: 'advanced',
  label: 'Inspection',
  description:
    'Checklist templates and runs against a subject. One engine for every site. Default off until a site turns it on.',
  version: '0.1.0',
  defaultEnabled: false,
  requires: ['product:media'],
  navViews: [{ key: 'admin', label: 'Inspection', href: '/admin/inspection' }],
  admin: {
    navGroup: {
      id: 'inspection',
      label: 'Inspection',
      href: '/admin/inspection',
      expandable: false,
      order: 62,
    },
    nav: [
      {
        group: 'inspection',
        label: 'Inspection',
        href: '/admin/inspection',
        order: 10,
        area: 'inspection',
        exact: true,
      },
    ],
    areas: [{ key: 'inspection', label: 'Inspection' }],
    routes: [
      {
        path: 'inspection',
        pageImportPath: '@/modules/inspection/admin/InspectionAdminPage',
        pageExportName: 'default',
      },
    ],
  },
  doors: [{ id: 'inspection-api', importPath: '@/modules/inspection/api.server' }],
})
