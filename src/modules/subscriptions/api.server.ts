/**
 * Host shim — server door lives in `@seraxes/module-subscriptions`.
 *
 * Callers and Core retention use `@/modules/subscriptions/api.server` only.
 * Do not import the package store or schema.
 *
 * Re-export the installed package. Core Update keeps the pinned Subscriptions
 * version, so a named import of a newer export fails the build.
 *
 * Account doors: exportOwnSubscriptionsRecord / hideOwnedSubscriptionsContent /
 * purgeOwnSubscriptionsRecord on `subscriptions-api-server` (`loadModuleDoor`).
 */

import 'server-only'

export * from '@seraxes/module-subscriptions/api.server'
export type * from '@seraxes/module-subscriptions/api.server'
