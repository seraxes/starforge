/**
 * product:payments account doors — export / hide / purge.
 *
 * Core calls these through `loadModuleDoor('payments-api-server')`.
 * Hide keeps every registered table’s rows. Purge runs only when Core asks
 * after retention + final approval. This pack does not own the one-year clock.
 * A staff account is refused by the member hide flow (`staff_account`).
 */

/** Every `sf_pay_*` table must appear here with export, hide, and purge. */
export const PAYMENTS_ACCOUNT_TABLE_NAMES = [
  'sf_pay_settings',
  'sf_pay_carts',
  'sf_pay_cart_lines',
  'sf_pay_merchants',
  'sf_pay_merchant_credentials',
  'sf_pay_collect_entitlements',
  'sf_pay_orders',
  'sf_pay_order_lines',
  'sf_pay_intents',
  'sf_pay_invoices',
  'sf_pay_invoice_lines',
  'sf_pay_fiscal_outbox',
  'sf_pay_invoice_sequences',
  'sf_pay_coupons',
  'sf_pay_coupon_redemptions',
  'sf_pay_recurring',
] as const

export type PaymentsAccountTableName = (typeof PAYMENTS_ACCOUNT_TABLE_NAMES)[number]

export type AccountCartRow = {
  id: string
  userId: string | null
  guestToken: string | null
  currency: string
  status: string
  createdAt: Date
  updatedAt: Date
}

export type AccountCartLineRow = {
  id: string
  cartId: string
  sourceModule: string
  sourceType: string
  sourceId: string
  title: string
  qty: number
  createdAt: Date
}

export type AccountMerchantRow = {
  id: string
  userId: string
  displayName: string
  status: string
  createdAt: Date
  updatedAt: Date
}

export type AccountMerchantCredentialRow = {
  id: string
  merchantId: string
  kind: string
  /** Never exported in cleartext — export redacts this. */
  secretCipher: string
  meta: Record<string, unknown>
  updatedAt: Date
}

export type AccountCollectEntitlementRow = {
  userId: string
  canCollectPayments: boolean
  source: string
  updatedAt: Date
}

export type AccountOrderRow = {
  id: string
  cartId: string | null
  userId: string | null
  merchantId: string | null
  buyerEmail: string
  status: string
  idempotencyKey: string
  method: string
  createdAt: Date
  updatedAt: Date
}

export type AccountOrderLineRow = {
  id: string
  orderId: string
  sourceModule: string
  sourceType: string
  sourceId: string
  title: string
  qty: number
}

export type AccountIntentRow = {
  id: string
  orderId: string
  provider: string
  status: string
  amountMinor: number
  currency: string
  createdAt: Date
  updatedAt: Date
}

export type AccountInvoiceRow = {
  id: string
  orderId: string
  invoiceNumber: string
  kind: string
  createdAt: Date
}

export type AccountInvoiceLineRow = {
  id: string
  invoiceId: string
  title: string
  qty: number
}

export type AccountFiscalOutboxRow = {
  id: string
  invoiceId: string
  action: string
  status: string
  createdAt: Date
  updatedAt: Date
}

export type AccountCouponRedemptionRow = {
  id: string
  couponId: string
  orderId: string
  discountMinor: number
  createdAt: Date
}

export type AccountRecurringRow = {
  id: string
  userId: string
  method: string
  status: string
  sourceModule: string
  sourceType: string
  sourceId: string
  createdAt: Date
  updatedAt: Date
}

export type PaymentsAccountBag = {
  settings: Map<string, { id: string }>
  carts: Map<string, AccountCartRow>
  cartLines: Map<string, AccountCartLineRow>
  merchants: Map<string, AccountMerchantRow>
  merchantCredentials: Map<string, AccountMerchantCredentialRow>
  collectEntitlements: Map<string, AccountCollectEntitlementRow>
  orders: Map<string, AccountOrderRow>
  orderLines: Map<string, AccountOrderLineRow>
  intents: Map<string, AccountIntentRow>
  invoices: Map<string, AccountInvoiceRow>
  invoiceLines: Map<string, AccountInvoiceLineRow>
  fiscalOutbox: Map<string, AccountFiscalOutboxRow>
  invoiceSequences: Map<string, { id: string; year: number; prefix: string }>
  coupons: Map<string, { id: string; code: string }>
  couponRedemptions: Map<string, AccountCouponRedemptionRow>
  recurring: Map<string, AccountRecurringRow>
}

export type PaymentsAccountTableHandlers = {
  table: PaymentsAccountTableName
  exportRows: (bag: PaymentsAccountBag, userId: string) => unknown[]
  /** Must keep rows. */
  hide: (bag: PaymentsAccountBag, userId: string, now: Date) => void
  /** Hard-delete this user’s rows from the table. */
  purge: (bag: PaymentsAccountBag, userId: string) => void
}

export type AccountDoorRefuseReason =
  | 'invalid'
  | 'disabled'
  | 'staff_account'
  | 'not_found'

export type AccountHideResult =
  | { ok: true; purged: false }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountPurgeResult =
  | { ok: true; purged: true }
  | { ok: false; reason: AccountDoorRefuseReason }

export type AccountExportPayload = {
  exportedAt: string
  userId: string
  tables: Record<PaymentsAccountTableName, unknown[]>
}

/** Parse `pgTable('sf_pay_…')` names from schema.ts source text. */
export function listSfPayTablesFromSchemaSource(source: string): string[] {
  const found = new Set<string>()
  for (const match of source.matchAll(/pgTable\(\s*['"](sf_pay_[a-z0-9_]+)['"]/g)) {
    const name = match[1]
    if (name) found.add(name)
  }
  return [...found].sort()
}

export function listRegisteredPaymentsAccountTables(): PaymentsAccountTableName[] {
  return [...PAYMENTS_ACCOUNT_TABLE_NAMES]
}

function emptyBag(): PaymentsAccountBag {
  return {
    settings: new Map(),
    carts: new Map(),
    cartLines: new Map(),
    merchants: new Map(),
    merchantCredentials: new Map(),
    collectEntitlements: new Map(),
    orders: new Map(),
    orderLines: new Map(),
    intents: new Map(),
    invoices: new Map(),
    invoiceLines: new Map(),
    fiscalOutbox: new Map(),
    invoiceSequences: new Map(),
    coupons: new Map(),
    couponRedemptions: new Map(),
    recurring: new Map(),
  }
}

function ownedCartIds(bag: PaymentsAccountBag, userId: string): Set<string> {
  return new Set(
    [...bag.carts.values()]
      .filter((row) => row.userId === userId)
      .map((row) => row.id),
  )
}

function ownedMerchantIds(bag: PaymentsAccountBag, userId: string): Set<string> {
  return new Set(
    [...bag.merchants.values()]
      .filter((row) => row.userId === userId)
      .map((row) => row.id),
  )
}

function ownedOrderIds(bag: PaymentsAccountBag, userId: string): Set<string> {
  return new Set(
    [...bag.orders.values()]
      .filter((row) => row.userId === userId)
      .map((row) => row.id),
  )
}

function ownedInvoiceIds(bag: PaymentsAccountBag, userId: string): Set<string> {
  const orders = ownedOrderIds(bag, userId)
  return new Set(
    [...bag.invoices.values()]
      .filter((row) => orders.has(row.orderId))
      .map((row) => row.id),
  )
}

/** Registry: one entry per `sf_pay_*` table with export / hide / purge. */
export const PAYMENTS_ACCOUNT_REGISTRY: readonly PaymentsAccountTableHandlers[] = [
  {
    table: 'sf_pay_settings',
    exportRows: () => [],
    hide: () => {
      /* site settings — keep */
    },
    purge: () => {
      /* site settings — not purged with a member */
    },
  },
  {
    table: 'sf_pay_carts',
    exportRows: (bag, userId) =>
      [...bag.carts.values()].filter((row) => row.userId === userId),
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.carts) {
        if (row.userId === userId) bag.carts.delete(id)
      }
    },
  },
  {
    table: 'sf_pay_cart_lines',
    exportRows: (bag, userId) => {
      const carts = ownedCartIds(bag, userId)
      return [...bag.cartLines.values()].filter((row) => carts.has(row.cartId))
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      // Call while carts still exist so ownership is known.
      const carts = ownedCartIds(bag, userId)
      for (const [id, row] of bag.cartLines) {
        if (carts.has(row.cartId)) bag.cartLines.delete(id)
      }
    },
  },
  {
    table: 'sf_pay_merchants',
    exportRows: (bag, userId) =>
      [...bag.merchants.values()].filter((row) => row.userId === userId),
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.merchants) {
        if (row.userId === userId) bag.merchants.delete(id)
      }
    },
  },
  {
    table: 'sf_pay_merchant_credentials',
    exportRows: (bag, userId) => {
      const merchants = ownedMerchantIds(bag, userId)
      return [...bag.merchantCredentials.values()]
        .filter((row) => merchants.has(row.merchantId))
        .map((row) => ({
          ...row,
          secretCipher: '',
        }))
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const merchants = ownedMerchantIds(bag, userId)
      for (const [id, row] of bag.merchantCredentials) {
        if (merchants.has(row.merchantId)) bag.merchantCredentials.delete(id)
      }
    },
  },
  {
    table: 'sf_pay_collect_entitlements',
    exportRows: (bag, userId) => {
      const row = bag.collectEntitlements.get(userId)
      return row ? [row] : []
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      bag.collectEntitlements.delete(userId)
    },
  },
  {
    table: 'sf_pay_orders',
    exportRows: (bag, userId) =>
      [...bag.orders.values()].filter((row) => row.userId === userId),
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.orders) {
        if (row.userId === userId) bag.orders.delete(id)
      }
    },
  },
  {
    table: 'sf_pay_order_lines',
    exportRows: (bag, userId) => {
      const orders = ownedOrderIds(bag, userId)
      return [...bag.orderLines.values()].filter((row) => orders.has(row.orderId))
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const orders = ownedOrderIds(bag, userId)
      for (const [id, row] of bag.orderLines) {
        if (orders.has(row.orderId)) bag.orderLines.delete(id)
      }
    },
  },
  {
    table: 'sf_pay_intents',
    exportRows: (bag, userId) => {
      const orders = ownedOrderIds(bag, userId)
      return [...bag.intents.values()].filter((row) => orders.has(row.orderId))
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const orders = ownedOrderIds(bag, userId)
      for (const [id, row] of bag.intents) {
        if (orders.has(row.orderId)) bag.intents.delete(id)
      }
    },
  },
  {
    table: 'sf_pay_invoices',
    exportRows: (bag, userId) => {
      const orders = ownedOrderIds(bag, userId)
      return [...bag.invoices.values()].filter((row) => orders.has(row.orderId))
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const orders = ownedOrderIds(bag, userId)
      for (const [id, row] of bag.invoices) {
        if (orders.has(row.orderId)) bag.invoices.delete(id)
      }
    },
  },
  {
    table: 'sf_pay_invoice_lines',
    exportRows: (bag, userId) => {
      const invoices = ownedInvoiceIds(bag, userId)
      return [...bag.invoiceLines.values()].filter((row) => invoices.has(row.invoiceId))
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const invoices = ownedInvoiceIds(bag, userId)
      for (const [id, row] of bag.invoiceLines) {
        if (invoices.has(row.invoiceId)) bag.invoiceLines.delete(id)
      }
    },
  },
  {
    table: 'sf_pay_fiscal_outbox',
    exportRows: (bag, userId) => {
      const invoices = ownedInvoiceIds(bag, userId)
      return [...bag.fiscalOutbox.values()].filter((row) => invoices.has(row.invoiceId))
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const invoices = ownedInvoiceIds(bag, userId)
      for (const [id, row] of bag.fiscalOutbox) {
        if (invoices.has(row.invoiceId)) bag.fiscalOutbox.delete(id)
      }
    },
  },
  {
    table: 'sf_pay_invoice_sequences',
    exportRows: () => [],
    hide: () => {
      /* site sequences — keep */
    },
    purge: () => {
      /* site sequences — not purged with a member */
    },
  },
  {
    table: 'sf_pay_coupons',
    exportRows: () => [],
    hide: () => {
      /* site catalog — keep */
    },
    purge: () => {
      /* site catalog — not purged with a member */
    },
  },
  {
    table: 'sf_pay_coupon_redemptions',
    exportRows: (bag, userId) => {
      const orders = ownedOrderIds(bag, userId)
      return [...bag.couponRedemptions.values()].filter((row) => orders.has(row.orderId))
    },
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      const orders = ownedOrderIds(bag, userId)
      for (const [id, row] of bag.couponRedemptions) {
        if (orders.has(row.orderId)) bag.couponRedemptions.delete(id)
      }
    },
  },
  {
    table: 'sf_pay_recurring',
    exportRows: (bag, userId) =>
      [...bag.recurring.values()].filter((row) => row.userId === userId),
    hide: () => {
      /* keep rows */
    },
    purge: (bag, userId) => {
      for (const [id, row] of bag.recurring) {
        if (row.userId === userId) bag.recurring.delete(id)
      }
    },
  },
]

/**
 * GDPR-style export of this member’s Payments rows.
 * Returns null when userId is empty (caller treats as omit).
 */
export function exportOwnPaymentsRecord(
  bag: PaymentsAccountBag,
  userId: string,
  opts?: { now?: Date },
): AccountExportPayload | null {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = {} as Record<PaymentsAccountTableName, unknown[]>
  for (const handlers of PAYMENTS_ACCOUNT_REGISTRY) {
    tables[handlers.table] = handlers.exportRows(bag, id)
  }
  return {
    exportedAt: now.toISOString(),
    userId: id,
    tables,
  }
}

/**
 * Member / Core hide door. Keeps every table’s rows.
 * Never calls purge. Staff accounts are refused (`staff_account`).
 */
export function hideOwnedPaymentsContent(
  bag: PaymentsAccountBag,
  input: { userId: string; isStaff?: boolean },
  opts?: { now?: Date },
): AccountHideResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }

  const now = opts?.now ?? new Date()
  for (const handlers of PAYMENTS_ACCOUNT_REGISTRY) {
    handlers.hide(bag, userId, now)
  }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s rows from every registered table.
 * Not called by the member hide flow. Child tables run before parents so ownership is known.
 */
export function purgeOwnPaymentsRecord(
  bag: PaymentsAccountBag,
  input: { userId: string },
): AccountPurgeResult {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  const byTable = new Map(PAYMENTS_ACCOUNT_REGISTRY.map((row) => [row.table, row]))
  const order: PaymentsAccountTableName[] = [
    'sf_pay_cart_lines',
    'sf_pay_merchant_credentials',
    'sf_pay_coupon_redemptions',
    'sf_pay_fiscal_outbox',
    'sf_pay_invoice_lines',
    'sf_pay_invoices',
    'sf_pay_intents',
    'sf_pay_order_lines',
    'sf_pay_orders',
    'sf_pay_carts',
    'sf_pay_merchants',
    'sf_pay_collect_entitlements',
    'sf_pay_recurring',
    'sf_pay_settings',
    'sf_pay_invoice_sequences',
    'sf_pay_coupons',
  ]
  for (const table of order) {
    byTable.get(table)?.purge(bag, userId)
  }
  return { ok: true, purged: true }
}

/**
 * In-memory account bag for unit tests.
 * Optional `onPurge` / `onHide` let tests assert the member path never purges.
 */
export function createAccountMemory(opts?: {
  now?: () => Date
  onPurge?: (userId: string) => void
  onHide?: (userId: string) => void
}): {
  bag: PaymentsAccountBag
  exportOwn: (userId: string) => AccountExportPayload | null
  hideOwned: (input: { userId: string; isStaff?: boolean }) => AccountHideResult
  purgeOwn: (input: { userId: string }) => AccountPurgeResult
  seedCart: (row: AccountCartRow) => void
  seedCartLine: (row: AccountCartLineRow) => void
  seedOrder: (row: AccountOrderRow) => void
  seedOrderLine: (row: AccountOrderLineRow) => void
  seedRecurring: (row: AccountRecurringRow) => void
  countOwnedOrders: (userId: string) => number
  countOwnedCarts: (userId: string) => number
} {
  const bag = emptyBag()
  const now = opts?.now ?? (() => new Date())

  return {
    bag,
    exportOwn: (userId) => exportOwnPaymentsRecord(bag, userId, { now: now() }),
    hideOwned: (input) => {
      opts?.onHide?.(input.userId.trim())
      return hideOwnedPaymentsContent(bag, input, { now: now() })
    },
    purgeOwn: (input) => {
      opts?.onPurge?.(input.userId.trim())
      return purgeOwnPaymentsRecord(bag, input)
    },
    seedCart: (row) => {
      bag.carts.set(row.id, row)
    },
    seedCartLine: (row) => {
      bag.cartLines.set(row.id, row)
    },
    seedOrder: (row) => {
      bag.orders.set(row.id, row)
    },
    seedOrderLine: (row) => {
      bag.orderLines.set(row.id, row)
    },
    seedRecurring: (row) => {
      bag.recurring.set(row.id, row)
    },
    countOwnedOrders: (userId) =>
      [...bag.orders.values()].filter((row) => row.userId === userId).length,
    countOwnedCarts: (userId) =>
      [...bag.carts.values()].filter((row) => row.userId === userId).length,
  }
}
