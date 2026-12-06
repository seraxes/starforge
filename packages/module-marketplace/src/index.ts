/**
 * @starforge/module-marketplace — optional Marketplace pack.
 * Schema stays in the host (`src/modules/marketplace/schema.ts`). Media and
 * Email Manager stay in the core tree behind their public doors. Payments and
 * Profiles are packages reached only through `@/modules/payments/api` and
 * `@/modules/profiles/api.server`. Social and Subscriptions are optional edges
 * (Social via its public door / soft load; Subscriptions via
 * `@/modules/subscriptions/api`). Never call `getMailer()`. Message packs stay
 * under `src/modules/marketplace/messages` for codegen.
 */

export { MARKETPLACE_MODULE_ID } from './ids'
export { runMarketplaceDoor } from './door'
export type { MarketplaceDoorResult } from './door'
