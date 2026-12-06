/**
 * Host shim — server door lives in `@seraxes/module-social`.
 *
 *   import { isSocialModuleEnabled, runSocialDoor } from '@/modules/social/api.server'
 */

import 'server-only'

export * from '@seraxes/module-social/api.server'
export type * from '@seraxes/module-social/api.server'
