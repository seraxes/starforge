import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * product:fleet — slice 3: leave, holidays, rentals, home-run (+ slice 2 shifts).
 * defaultEnabled: false. Plan: docs/project-context/docs/fleet-build-spec.md
 */
export default defineStarforgeModule({
  id: 'product:fleet',
  kind: 'product',
  layer: 'advanced',
  label: 'Fleet',
  description:
    'Stations, vehicles, shifts, leave, holidays, rentals, and home-run. Default off until a PrimeOne site turns it on.',
  version: '0.3.0',
  defaultEnabled: false,
  requires: ['product:media'],
  optionalRequires: ['product:onboarding'],
  navViews: [{ key: 'admin', label: 'Fleet', href: '/admin/fleet/stations' }],
  admin: {
    navGroup: {
      id: 'fleet',
      label: 'Fleet',
      href: '/admin/fleet/stations',
      expandable: true,
      order: 58,
    },
    nav: [
      {
        group: 'fleet',
        label: 'Stations',
        href: '/admin/fleet/stations',
        order: 10,
        area: 'fleet',
        exact: true,
      },
      {
        group: 'fleet',
        label: 'Vehicles',
        href: '/admin/fleet/vehicles',
        order: 20,
        area: 'fleet',
      },
      {
        group: 'fleet',
        label: 'Shifts',
        href: '/admin/fleet/shifts',
        order: 30,
        area: 'fleet',
      },
      {
        group: 'fleet',
        label: 'Leave',
        href: '/admin/fleet/leave',
        order: 40,
        area: 'fleet',
      },
      {
        group: 'fleet',
        label: 'Holidays',
        href: '/admin/fleet/holidays',
        order: 50,
        area: 'fleet',
      },
      {
        group: 'fleet',
        label: 'Rentals',
        href: '/admin/fleet/rentals',
        order: 60,
        area: 'fleet',
      },
      {
        group: 'fleet',
        label: 'Home-run',
        href: '/admin/fleet/home-run',
        order: 70,
        area: 'fleet',
      },
    ],
    areas: [{ key: 'fleet', label: 'Fleet' }],
    routes: [
      {
        path: 'fleet/stations',
        pageImportPath: '@/modules/fleet/admin/FleetStationsPage',
        pageExportName: 'default',
      },
      {
        path: 'fleet/vehicles',
        pageImportPath: '@/modules/fleet/admin/FleetVehiclesPage',
        pageExportName: 'default',
      },
      {
        path: 'fleet/shifts',
        pageImportPath: '@/modules/fleet/admin/FleetShiftsPage',
        pageExportName: 'default',
      },
      {
        path: 'fleet/leave',
        pageImportPath: '@/modules/fleet/admin/FleetLeavePage',
        pageExportName: 'default',
      },
      {
        path: 'fleet/holidays',
        pageImportPath: '@/modules/fleet/admin/FleetHolidaysPage',
        pageExportName: 'default',
      },
      {
        path: 'fleet/rentals',
        pageImportPath: '@/modules/fleet/admin/FleetRentalsPage',
        pageExportName: 'default',
      },
      {
        path: 'fleet/home-run',
        pageImportPath: '@/modules/fleet/admin/FleetHomeRunPage',
        pageExportName: 'default',
      },
    ],
  },
  doors: [{ id: 'fleet-api', importPath: '@/modules/fleet/api.server' }],
  db: { schema: 'src/modules/fleet/schema.ts' },
})
