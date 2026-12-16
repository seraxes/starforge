/**
 * Host shim — server door lives in `@seraxes/module-ads`.
 *
 *   import { listPackages, findPackageById } from '@/modules/ads/api.server'
 *
 * Re-export the installed package. Core Update keeps the pinned Ads version,
 * so a named import of a newer export fails the build.
 */

import 'server-only'

export * from '@seraxes/module-ads/api.server'
export type * from '@seraxes/module-ads/api.server'
