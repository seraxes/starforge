/**
 * @seraxes/module-ads — optional Ads pack.
 * Schema stays in the host (`src/modules/ads/schema.ts`). Email Manager and
 * Forms stay in the core tree behind their public doors. Social, Subscriptions,
 * and Payments are packages reached only through `@/modules/social/api`,
 * `@/modules/subscriptions/api`, and `@/modules/payments/api`. Never call
 * `getMailer()`. This pack owns ad packages, placements, and campaigns —
 * Payments charges; do not put cart, checkout, or coupon tables here.
 */

export { ADS_MODULE_ID } from './ids'
export { bootAds } from './boot'
