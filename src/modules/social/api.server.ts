/**
 * Host shim — server door lives in `@starforge/module-social`.
 *
 *   import { isSocialModuleEnabled, runSocialDoor } from '@/modules/social/api.server'
 */

import 'server-only'

export * from '@starforge/module-social/api.server'
export type * from '@starforge/module-social/api.server'
