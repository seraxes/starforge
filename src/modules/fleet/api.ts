/**
 * Host shim — client door lives in `@seraxes/module-fleet`.
 *
 *   import { FLEET_MODULE_ID, runFleetDoor } from '@/modules/fleet/api'
 *
 * Server mutations (book / approve / cancel / reassign / reads) stay on
 * `@/modules/fleet/api.server`.
 * Other packs must call this path only — not the package store or schema.
 */

export { FLEET_MODULE_ID, runFleetDoor } from '@seraxes/module-fleet/api'
export type { FleetDoorResult } from '@seraxes/module-fleet/api'
