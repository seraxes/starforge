import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * product:events — Events + venues + registration + ticket tiers.
 * Implementation lives in `@seraxes/module-events`. This host file is the
 * thin manifest for `manifest-index` (schema / CSS / messages stay here).
 * Account doors: exportOwnEventsRecord / hideOwnedEventsContent / purgeOwnEventsRecord
 * on `events-api-server`.
 */
export default defineStarforgeModule({
  id: 'product:events',
  kind: 'product',
  layer: 'advanced',
  label: 'Events',
  description:
    'Events + venues — admin CRUD, categories, public views (upcoming/calendar/map/list), registration, featured + calendar particles.',
  version: '0.6.5',
  defaultEnabled: true,
  requires: [
    'product:forms',
    'product:media',
    'product:rich-editor',
    'product:payments',
    'product:profiles',
    'product:maps',
  ],
  optionalRequires: ['product:email-manager', 'form', 'product:social'],
  /** Public view chrome — pack-owned (not Skin, not styles.css). */
  styles: ['@/modules/events/events.css'],
  boot: {
    importPath: '@/modules/events/boot',
    exportName: 'bootEvents',
  },
  i18n: {
    namespaces: ['product:events'],
  },
  navViews: [
    { key: 'public', label: 'Events', href: '/events' },
    { key: 'manage', label: 'Event manager', href: '/account/events/manage' },
    { key: 'admin', label: 'Events admin', href: '/admin/events' },
    { key: 'categories', label: 'Categories', href: '/admin/events/categories' },
    { key: 'venues', label: 'Venues', href: '/admin/events/venues' },
    { key: 'parties', label: 'Parties', href: '/admin/events/parties' },
    { key: 'tiers', label: 'Ticket tiers', href: '/admin/events/tiers' },
    { key: 'registrants', label: 'Registrants', href: '/admin/events/registrants' },
    { key: 'check-in', label: 'Check-in', href: '/admin/events/check-in' },
    { key: 'settings', label: 'Events settings', href: '/admin/events/settings' },
  ],
  admin: {
    navGroup: {
      id: 'events',
      label: 'Events',
      href: '/admin/events',
      expandable: true,
      order: 48,
    },
    nav: [
      {
        group: 'events',
        label: 'Events',
        href: '/admin/events',
        order: 10,
        area: 'events',
        exact: true,
      },
      {
        group: 'events',
        label: 'Categories',
        href: '/admin/events/categories',
        order: 15,
        area: 'events',
      },
      {
        group: 'events',
        label: 'Venues',
        href: '/admin/events/venues',
        order: 20,
        area: 'events',
      },
      {
        group: 'events',
        label: 'Parties',
        href: '/admin/events/parties',
        order: 22,
        area: 'events',
      },
      {
        group: 'events',
        label: 'Tiers',
        href: '/admin/events/tiers',
        order: 25,
        area: 'events',
      },
      {
        group: 'events',
        label: 'Registrants',
        href: '/admin/events/registrants',
        order: 28,
        area: 'events',
      },
      {
        group: 'events',
        label: 'Check-in',
        href: '/admin/events/check-in',
        order: 29,
        area: 'events',
      },
      {
        group: 'events',
        label: 'Settings',
        href: '/admin/events/settings',
        order: 30,
        area: 'events',
      },
    ],
    areas: [{ key: 'events', label: 'Events' }],
    routes: [
      {
        path: 'events',
        pageImportPath: '@/modules/events/admin/EventsListPage',
        pageExportName: 'default',
      },
      {
        path: 'events/categories',
        pageImportPath: '@/modules/events/admin/EventsCategoriesPage',
        pageExportName: 'default',
      },
      {
        path: 'events/venues',
        pageImportPath: '@/modules/events/admin/EventsVenuesPage',
        pageExportName: 'default',
      },
      {
        path: 'events/parties',
        pageImportPath: '@/modules/events/admin/EventsPartiesPage',
        pageExportName: 'default',
      },
      {
        path: 'events/tiers',
        pageImportPath: '@/modules/events/admin/EventsTiersPage',
        pageExportName: 'default',
      },
      {
        path: 'events/registrants',
        pageImportPath: '@/modules/events/admin/EventsRegistrantsPage',
        pageExportName: 'default',
      },
      {
        path: 'events/check-in',
        pageImportPath: '@/modules/events/admin/EventsCheckInPage',
        pageExportName: 'default',
      },
      {
        path: 'events/settings',
        pageImportPath: '@/modules/events/admin/EventsSettingsPage',
        pageExportName: 'default',
      },
      {
        path: 'events/[eventId]',
        pageImportPath: '@/modules/events/admin/EventEditPage',
        pageExportName: 'default',
      },
    ],
    dashboard: [
      {
        id: 'events.upcoming',
        title: 'Events',
        order: 170,
        size: 'md',
        area: 'events',
        widgetImportPath: '@/modules/events/dashboard/EventsUpcomingWidget',
        widgetExportName: 'EventsUpcomingWidget',
        statsImportPath: '@/modules/events/dashboard/events-stats',
        statsExportName: 'loadEventsUpcomingStats',
      },
    ],
  },
  publicRoutes: [
    {
      path: 'events',
      pageImportPath: '@/modules/events/public/EventsHubPage',
      reexport: ['generateMetadata'],
    },
    {
      path: 'events/[slug]',
      pageImportPath: '@/modules/events/public/EventDetailPage',
      reexport: ['generateMetadata'],
    },
    {
      path: 'events/[slug]/registration',
      pageImportPath: '@/modules/events/public/EventRegistrationPage',
      reexport: ['generateMetadata'],
    },
    {
      path: 'events/ticket/[registrationId]',
      pageImportPath: '@/modules/events/public/EventTicketPage',
      reexport: ['generateMetadata'],
    },
    {
      path: 'account/events/manage',
      pageImportPath: '@/modules/events/public/AccountEventsManagePage',
      reexport: ['metadata'],
      dynamic: 'force-dynamic',
    },
    {
      path: 'account/events/new',
      pageImportPath: '@/modules/events/public/AccountEventsNewPage',
      reexport: ['metadata'],
      dynamic: 'force-dynamic',
    },
    {
      path: 'account/events/manage/team',
      pageImportPath: '@/modules/events/public/AccountEventsManageTeamPage',
      reexport: ['metadata'],
      dynamic: 'force-dynamic',
    },
    {
      path: 'account/events/manage/[eventId]',
      pageImportPath: '@/modules/events/public/AccountEventsManageEditPage',
      reexport: ['metadata'],
      dynamic: 'force-dynamic',
    },
    {
      path: 'account/events/venues',
      pageImportPath: '@/modules/events/public/AccountEventsVenuesPage',
      reexport: ['metadata'],
      dynamic: 'force-dynamic',
    },
    {
      path: 'account/events/venues/new',
      pageImportPath: '@/modules/events/public/AccountEventsVenuesNewPage',
      reexport: ['metadata'],
      dynamic: 'force-dynamic',
    },
    {
      path: 'account/events/venues/[venueId]',
      pageImportPath: '@/modules/events/public/AccountEventsVenuesEditPage',
      reexport: ['metadata'],
      dynamic: 'force-dynamic',
    },
    {
      path: 'account/events/books',
      pageImportPath: '@/modules/events/public/AccountEventsBooksPage',
      reexport: ['metadata'],
      dynamic: 'force-dynamic',
    },
    {
      path: 'account/events/books/[bookId]',
      pageImportPath: '@/modules/events/public/AccountEventsBooksEditPage',
      reexport: ['metadata'],
      dynamic: 'force-dynamic',
    },
  ],
  apiRoutes: [
    {
      path: 'events/[eventId]/ics',
      routeImportPath: '@/modules/events/routes/ics-route',
      handlers: ['GET'],
    },
    {
      path: 'admin/events/registrants/export',
      routeImportPath: '@/modules/events/routes/registrants-export-route',
      handlers: ['GET'],
      dynamic: 'force-dynamic',
    },
  ],
  hostPages: [
    {
      id: 'account-events',
      importPath: '@/modules/events/public/AccountEventsPage',
    },
  ],
  doors: [
    { id: 'events-api', importPath: '@/modules/events/api' },
    { id: 'events-api-server', importPath: '@/modules/events/api.server' },
  ],
  db: { schema: 'src/modules/events/schema.ts' },
})
