/**
 * @starforge/module-payments — optional Payments pack.
 * Schema stays in the host (`src/modules/payments/schema.ts`). Email Manager
 * stays in the core tree (`requires` only). Gateway / fiscal adapters stay in
 * `src/core/payments`. Message packs stay under `src/modules/payments/messages`
 * for codegen.
 */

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
