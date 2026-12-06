import { defineStarforgeModule } from '@/core/modules/define-module'

/**
 * product:payments — shared cart, checkout, orders, VAT invoices, gateway orchestration.
 * Implementation lives in `@starforge/module-payments`; schema and messages stay here.
 * Consumers (Events, Shop, Subscriptions, Ads) call `@/modules/payments/api` only.
 * Email via Email Manager (stays in the core tree); gateways via Core `src/core/payments`.
 * Account doors: exportOwnPaymentsRecord / hideOwnedPaymentsContent / purgeOwnPaymentsRecord
 * on `payments-api-server`.
 */
export default defineStarforgeModule({
  id: 'product:payments',
  kind: 'product',
  layer: 'base',
  label: 'Payments',
  description:
    'Shared commerce — cart, checkout, VAT-proof orders/invoices, offline + Barion/Stripe/PayPal. No per-module payment UIs; receipts via Email Manager.',
  version: '0.1.0',
  defaultEnabled: true,
  requires: ['product:email-manager'],
  i18n: {
    namespaces: ['product:payments'],
  },
  navViews: [
    { key: 'admin', label: 'Payments', href: '/admin/payments' },
    { key: 'orders', label: 'Orders', href: '/admin/payments/orders' },
    { key: 'invoices', label: 'Invoices', href: '/admin/payments/invoices' },
    { key: 'coupons', label: 'Coupons', href: '/admin/payments/coupons' },
    { key: 'merchants', label: 'Merchants', href: '/admin/payments/merchants' },
    { key: 'merchant', label: 'My merchant', href: '/admin/payments/merchant' },
    { key: 'settings', label: 'Payments settings', href: '/admin/payments/settings' },
  ],
  admin: {
    navGroup: {
      id: 'payments',
      label: 'Payments',
      href: '/admin/payments',
      expandable: true,
      order: 46,
    },
    nav: [
      {
        group: 'payments',
        label: 'Overview',
        href: '/admin/payments',
        order: 10,
        area: 'payments',
        exact: true,
      },
      {
        group: 'payments',
        label: 'Orders',
        href: '/admin/payments/orders',
        order: 20,
        area: 'payments',
      },
      {
        group: 'payments',
        label: 'Invoices',
        href: '/admin/payments/invoices',
        order: 30,
        area: 'payments',
      },
      {
        group: 'payments',
        label: 'Coupons',
        href: '/admin/payments/coupons',
        order: 32,
        area: 'payments',
      },
      {
        group: 'payments',
        label: 'Merchants',
        href: '/admin/payments/merchants',
        order: 34,
        area: 'payments',
      },
      {
        group: 'payments',
        label: 'My merchant',
        href: '/admin/payments/merchant',
        order: 35,
        area: 'payments-merchant',
      },
      {
        group: 'payments',
        label: 'Settings',
        href: '/admin/payments/settings',
        order: 40,
        area: 'payments',
      },
    ],
    areas: [
      { key: 'payments', label: 'Payments' },
      { key: 'payments-merchant', label: 'Payments merchant' },
    ],
    routes: [
      {
        path: 'payments',
        pageImportPath: '@/modules/payments/admin/PaymentsOverviewPage',
        pageExportName: 'default',
      },
      {
        path: 'payments/orders',
        pageImportPath: '@/modules/payments/admin/PaymentsOrdersPage',
        pageExportName: 'default',
      },
      {
        path: 'payments/orders/[orderId]',
        pageImportPath: '@/modules/payments/admin/PaymentsOrderDetailPage',
        pageExportName: 'default',
      },
      {
        path: 'payments/invoices',
        pageImportPath: '@/modules/payments/admin/PaymentsInvoicesPage',
        pageExportName: 'default',
      },
      {
        path: 'payments/coupons',
        pageImportPath: '@/modules/payments/admin/PaymentsCouponsPage',
        pageExportName: 'default',
      },
      {
        path: 'payments/settings',
        pageImportPath: '@/modules/payments/admin/PaymentsSettingsPage',
        pageExportName: 'default',
      },
      {
        path: 'payments/merchant',
        pageImportPath: '@/modules/payments/admin/PaymentsMerchantPage',
        pageExportName: 'default',
      },
      {
        path: 'payments/merchants',
        pageImportPath: '@/modules/payments/admin/PaymentsMerchantsPage',
        pageExportName: 'default',
      },
      {
        path: 'payments/merchants/[merchantId]',
        pageImportPath: '@/modules/payments/admin/PaymentsMerchantEditPage',
        pageExportName: 'default',
      },
    ],
    dashboard: [
      {
        id: 'payments.sales',
        title: 'Sales by source',
        order: 12,
        size: 'lg',
        area: 'payments',
        widgetImportPath: '@/modules/payments/dashboard/SalesBySourceWidget',
        widgetExportName: 'SalesBySourceWidget',
        statsImportPath: '@/modules/payments/dashboard/sales-stats',
        statsExportName: 'loadSalesBySourceStats',
      },
    ],
  },
  publicRoutes: [
    {
      path: 'checkout/[orderId]',
      pageImportPath: '@/modules/payments/public/CheckoutPage',
      reexport: ['generateMetadata'],
    },
  ],
  apiRoutes: [
    {
      path: 'payments/[provider]/webhook',
      routeImportPath: '@/modules/payments/routes/webhook-route',
      handlers: ['GET', 'POST'],
      runtime: 'nodejs',
    },
  ],
  doors: [
    { id: 'payments-api', importPath: '@/modules/payments/api' },
    { id: 'payments-api-server', importPath: '@/modules/payments/api.server' },
  ],
  db: { schema: 'src/modules/payments/schema.ts' },
})
