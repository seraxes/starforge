/**
 * @starforge/module-subscriptions — optional Subscriptions pack.
 * Schema stays in the host (`src/modules/subscriptions/schema.ts`). Payments
 * charges; this pack grants entitlements. Email Manager / Forms / Profiles stay
 * behind their public doors. Message packs stay under
 * `src/modules/subscriptions/messages` for codegen. The subscription-plans
 * particle ships in this package (not a second package).
 */

export {
  CHECKOUT_MODES,
  DEFAULT_SUBSCRIPTIONS_MODULE_SETTINGS,
  ENTITLEMENT_KEYS,
  LIFETIME_ENDS_AT,
  PLAN_SUBJECTS,
  PLAN_BILLING_PERIODS,
  defaultEntitlementKeysForSubject,
  formatBillingPeriodLabel,
  isCheckoutMode,
  isPlanBillingPeriod,
  normalizeBillingIntervalCount,
} from './types'
export type {
  AudienceResolve,
  CheckoutMode,
  EntitlementKey,
  PeriodStatus,
  PlanBillingPeriod,
  PlanSubject,
  SubscriptionPeriodRecord,
  SubscriptionPlanRecord,
  SubscriptionSeatRecord,
  SubscriptionsModuleSettings,
} from './types'
