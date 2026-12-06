/**
 * Host shim — door lives in `@starforge/module-social`.
 *
 *   import { SOCIAL_MODULE_ID, runSocialDoor } from '@/modules/social/api'
 *
 * Server reads, friendship mutations, posts, and Site Settings gates stay on
 * `@/modules/social/api.server`.
 * Other packs must call this path only — not the package store or schema.
 */

export * from '@starforge/module-social/api'
export type * from '@starforge/module-social/api'
