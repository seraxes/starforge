import 'server-only'

/**
 * product:payments public API (package).
 *
 * Host callers use `@/modules/payments/api`. Account doors stay on
 * `@/modules/payments/api.server` → `./api.server`.
 *
 * Do not invent a second cart / gateway UI in consumer modules.
 */

export {
  CONSUMER_SOURCE_DOCS,
  getPaymentConsumerHook,
  registerPaymentConsumerHook,
  runPaymentConsumerHook,
} from './consumer-hooks'
export type { PaymentConsumerHook, PaymentConsumerHookContext } from './consumer-hooks'

export {
  addCartLine,
  applyProviderPaymentResult,
  resolveProviderForProviderRef,
  createCart,
  getCartWithLines,
  expireAbandonedOnlineCheckouts,
  getOrderCheckoutStates,
  getOrderGrossByIds,
  getOrderWithLines,
  getPaymentsSettings,
  listInvoices,
  listOrders,
  markOrderPaid,
  processFiscalOutboxItem,
  requestOrderRefund,
  savePaymentsSettings,
  startCheckout,
  verifyAndCaptureOrder,
} from './store'
export type {
  OrderCheckoutState,
  OrderGrossSnapshot,
  RequestOrderRefundInput,
  RequestOrderRefundResult,
} from './store'

export {
  assertMayCollect,
  assertMayManageMerchant,
  grantCollectCapability,
  hasCollectCapability,
  isCollectCapabilityResolverRegistered,
  registerCollectCapabilityResolver,
} from './entitlement'
export type { CollectCapabilityResolver } from './entitlement'

export {
  createMerchantByEmail,
  ensureMerchantForUser,
  findUserByEmail,
  getMerchantById,
  getMerchantByUserId,
  listMerchantCredentialsPublic,
  listMerchantsForAdmin,
  listOfferedMerchantMethods,
  updateMerchantProfile,
  upsertMerchantCredential,
} from './merchant-store'
export type { CredentialPublic, MerchantAdminRow, MerchantRecord } from './merchant-store'

export { isCheckoutPaymentMethod, listMerchantPaymentMethods } from './merchant-methods'

export { PAYMENT_SOURCE_TYPES } from './types'
export type {
  BuyerInfo,
  CartLineInput,
  MarkPaidInput,
  OrderStatus,
  PaymentsSettings,
  StartCheckoutInput,
  StartCheckoutResult,
} from './types'

export {
  applyCouponToLines,
  computeCouponDiscountMinor,
  formatCouponDiscountInput,
  lineMatchesCouponScope,
  normalizeCouponCode,
  parseCouponDiscountInput,
} from './coupon-rules'
export type {
  AppliedCoupon,
  CouponDiscount,
  CouponDiscountMode,
  CouponLineInput,
  CouponRecord,
} from './coupon-rules'
export {
  createCoupon,
  deleteCoupon,
  findCouponByCode,
  findCouponById,
  listCoupons,
  resolveCouponForCheckout,
  setCouponActive,
  updateCoupon,
} from './coupons'
export type { SaveCouponInput } from './coupons'

export {
  cancelRecurring,
  createRecurring,
  findRecurringById,
} from './recurring'
export type { RecurringRecord } from './recurring'

export {
  formatMoneyMinor,
  majorToMinor,
  minorToMajor,
  computeMoneyLine,
  sumMoneyLines,
} from '@/core/payments'
