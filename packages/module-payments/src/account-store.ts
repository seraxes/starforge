/**
 * product:payments account doors — DB path for export / hide / purge.
 */

import 'server-only'

import { eq, inArray } from 'drizzle-orm'

import { db } from '@/core/db'

import type {
  AccountExportPayload,
  AccountHideResult,
  AccountPurgeResult,
  PaymentsAccountTableName,
} from './account'
import { PAYMENTS_ACCOUNT_TABLE_NAMES } from './account'
import {
  sfPayCartLines,
  sfPayCarts,
  sfPayCollectEntitlements,
  sfPayCouponRedemptions,
  sfPayFiscalOutbox,
  sfPayIntents,
  sfPayInvoiceLines,
  sfPayInvoices,
  sfPayMerchantCredentials,
  sfPayMerchants,
  sfPayOrderLines,
  sfPayOrders,
  sfPayRecurring,
} from '@/modules/payments/schema'

function emptyTables(): Record<PaymentsAccountTableName, unknown[]> {
  const tables = {} as Record<PaymentsAccountTableName, unknown[]>
  for (const name of PAYMENTS_ACCOUNT_TABLE_NAMES) {
    tables[name] = []
  }
  return tables
}

export async function exportOwnPaymentsRecordFromDb(
  userId: string,
  opts?: { now?: Date },
): Promise<AccountExportPayload | null> {
  const id = userId.trim()
  if (!id) return null
  const now = opts?.now ?? new Date()
  const tables = emptyTables()

  tables.sf_pay_settings = []
  tables.sf_pay_invoice_sequences = []
  tables.sf_pay_coupons = []

  tables.sf_pay_carts = await db.select().from(sfPayCarts).where(eq(sfPayCarts.userId, id))
  const cartIds = (tables.sf_pay_carts as { id: string }[]).map((row) => row.id)
  tables.sf_pay_cart_lines =
    cartIds.length > 0
      ? await db.select().from(sfPayCartLines).where(inArray(sfPayCartLines.cartId, cartIds))
      : []

  tables.sf_pay_merchants = await db
    .select()
    .from(sfPayMerchants)
    .where(eq(sfPayMerchants.userId, id))
  const merchantIds = (tables.sf_pay_merchants as { id: string }[]).map((row) => row.id)
  tables.sf_pay_merchant_credentials =
    merchantIds.length > 0
      ? (
          await db
            .select()
            .from(sfPayMerchantCredentials)
            .where(inArray(sfPayMerchantCredentials.merchantId, merchantIds))
        ).map((row) => ({ ...row, secretCipher: '' }))
      : []

  tables.sf_pay_collect_entitlements = await db
    .select()
    .from(sfPayCollectEntitlements)
    .where(eq(sfPayCollectEntitlements.userId, id))

  tables.sf_pay_orders = await db.select().from(sfPayOrders).where(eq(sfPayOrders.userId, id))
  const orderIds = (tables.sf_pay_orders as { id: string }[]).map((row) => row.id)

  tables.sf_pay_order_lines =
    orderIds.length > 0
      ? await db.select().from(sfPayOrderLines).where(inArray(sfPayOrderLines.orderId, orderIds))
      : []
  tables.sf_pay_intents =
    orderIds.length > 0
      ? await db.select().from(sfPayIntents).where(inArray(sfPayIntents.orderId, orderIds))
      : []
  tables.sf_pay_invoices =
    orderIds.length > 0
      ? await db.select().from(sfPayInvoices).where(inArray(sfPayInvoices.orderId, orderIds))
      : []
  const invoiceIds = (tables.sf_pay_invoices as { id: string }[]).map((row) => row.id)
  tables.sf_pay_invoice_lines =
    invoiceIds.length > 0
      ? await db
          .select()
          .from(sfPayInvoiceLines)
          .where(inArray(sfPayInvoiceLines.invoiceId, invoiceIds))
      : []
  tables.sf_pay_fiscal_outbox =
    invoiceIds.length > 0
      ? await db
          .select()
          .from(sfPayFiscalOutbox)
          .where(inArray(sfPayFiscalOutbox.invoiceId, invoiceIds))
      : []
  tables.sf_pay_coupon_redemptions =
    orderIds.length > 0
      ? await db
          .select()
          .from(sfPayCouponRedemptions)
          .where(inArray(sfPayCouponRedemptions.orderId, orderIds))
      : []

  tables.sf_pay_recurring = await db
    .select()
    .from(sfPayRecurring)
    .where(eq(sfPayRecurring.userId, id))

  return { exportedAt: now.toISOString(), userId: id, tables }
}

/**
 * Member / Core hide door. Keeps every Payments row.
 * Never calls purge. Staff accounts are refused.
 */
export async function hideOwnedPaymentsContentInDb(input: {
  userId: string
  isStaff?: boolean
}): Promise<AccountHideResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }
  if (input.isStaff) return { ok: false, reason: 'staff_account' }
  return { ok: true, purged: false }
}

/**
 * Core retention final-delete door. Removes this user’s Payments rows.
 * Not invoked by hideOwnedPaymentsContent.
 */
export async function purgeOwnPaymentsRecordFromDb(input: {
  userId: string
}): Promise<AccountPurgeResult> {
  const userId = input.userId.trim()
  if (!userId) return { ok: false, reason: 'invalid' }

  const cartIds = (
    await db.select({ id: sfPayCarts.id }).from(sfPayCarts).where(eq(sfPayCarts.userId, userId))
  ).map((row) => row.id)

  const merchantIds = (
    await db
      .select({ id: sfPayMerchants.id })
      .from(sfPayMerchants)
      .where(eq(sfPayMerchants.userId, userId))
  ).map((row) => row.id)

  const orderIds = (
    await db.select({ id: sfPayOrders.id }).from(sfPayOrders).where(eq(sfPayOrders.userId, userId))
  ).map((row) => row.id)

  const invoiceIds =
    orderIds.length > 0
      ? (
          await db
            .select({ id: sfPayInvoices.id })
            .from(sfPayInvoices)
            .where(inArray(sfPayInvoices.orderId, orderIds))
        ).map((row) => row.id)
      : []

  if (cartIds.length > 0) {
    await db.delete(sfPayCartLines).where(inArray(sfPayCartLines.cartId, cartIds))
  }
  if (merchantIds.length > 0) {
    await db
      .delete(sfPayMerchantCredentials)
      .where(inArray(sfPayMerchantCredentials.merchantId, merchantIds))
  }
  if (orderIds.length > 0) {
    await db
      .delete(sfPayCouponRedemptions)
      .where(inArray(sfPayCouponRedemptions.orderId, orderIds))
  }
  if (invoiceIds.length > 0) {
    await db.delete(sfPayFiscalOutbox).where(inArray(sfPayFiscalOutbox.invoiceId, invoiceIds))
    await db.delete(sfPayInvoiceLines).where(inArray(sfPayInvoiceLines.invoiceId, invoiceIds))
    await db.delete(sfPayInvoices).where(inArray(sfPayInvoices.id, invoiceIds))
  }
  if (orderIds.length > 0) {
    await db.delete(sfPayIntents).where(inArray(sfPayIntents.orderId, orderIds))
    await db.delete(sfPayOrderLines).where(inArray(sfPayOrderLines.orderId, orderIds))
    await db.delete(sfPayOrders).where(inArray(sfPayOrders.id, orderIds))
  }
  if (cartIds.length > 0) {
    await db.delete(sfPayCarts).where(inArray(sfPayCarts.id, cartIds))
  }
  if (merchantIds.length > 0) {
    await db.delete(sfPayMerchants).where(inArray(sfPayMerchants.id, merchantIds))
  }
  await db.delete(sfPayCollectEntitlements).where(eq(sfPayCollectEntitlements.userId, userId))
  await db.delete(sfPayRecurring).where(eq(sfPayRecurring.userId, userId))

  return { ok: true, purged: true }
}
