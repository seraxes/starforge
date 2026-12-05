import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * product:support — S6: public door + shift-change Fleet cancel/reassign.
 * defaultEnabled: false. Plan: docs/project-context/docs/company-pack-plan.md
 */
export default defineStarforgeModule({
  id: 'product:support',
  kind: 'product',
  layer: 'advanced',
  label: 'Support',
  description:
    'One ticket engine for faults, requests, delays, and workwear. Default off until a site turns it on.',
  version: '0.6.0',
  defaultEnabled: false,
  requires: ['product:forms', 'product:media', 'product:email-manager'],
  optionalRequires: ['product:fleet'],
  navViews: [
    { key: 'admin', label: 'Support', href: '/admin/support' },
    { key: 'requests', label: 'Requests', href: '/account/requests' },
  ],
  admin: {
    navGroup: {
      id: 'support',
      label: 'Support',
      href: '/admin/support',
      expandable: true,
      order: 59,
    },
    nav: [
      {
        group: 'support',
        label: 'Inbox',
        href: '/admin/support',
        order: 10,
        area: 'support',
        exact: true,
      },
      {
        group: 'support',
        label: 'Delay desk',
        href: '/admin/support/delay',
        order: 20,
        area: 'support',
        exact: true,
      },
      {
        group: 'support',
        label: 'Kinds',
        href: '/admin/support/kinds',
        order: 30,
        area: 'support',
        exact: true,
      },
    ],
    areas: [{ key: 'support', label: 'Support' }],
    routes: [
      {
        path: 'support',
        pageImportPath: '@/modules/support/admin/SupportInboxPage',
        pageExportName: 'default',
      },
      {
        path: 'support/delay',
        pageImportPath: '@/modules/support/admin/SupportDelayDeskPage',
        pageExportName: 'default',
      },
      {
        path: 'support/kinds',
        pageImportPath: '@/modules/support/admin/SupportKindsPage',
        pageExportName: 'default',
      },
      {
        path: 'support/[ticketId]',
        pageImportPath: '@/modules/support/admin/SupportTicketPage',
        pageExportName: 'default',
      },
    ],
  },
  doors: [{ id: 'support-api', importPath: '@/modules/support/api.server' }],
  /** Public Requests chrome — pack-owned (not Skin, not styles.css). */
  styles: ['@/modules/support/support.css'],
  publicRoutes: [
    {
      path: 'account/requests',
      pageImportPath: '@/modules/support/public/AccountRequestsPage',
      reexport: ['metadata'],
    },
  ],
  realtimeChannelAcl: {
    importPath: '@/modules/support/api.server',
    exportName: 'canSubscribeSupportChannel',
  },
  db: { schema: 'src/modules/support/schema.ts' },
})
