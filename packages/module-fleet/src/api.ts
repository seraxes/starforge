/**
 * product:fleet public door (client-safe surface).
 *
 *   import { FLEET_MODULE_ID, runFleetDoor } from '@/modules/fleet/api'
 *
 * Server mutations (book / approve / cancel / reassign / reads) stay on
 * `@/modules/fleet/api.server`.
 */

export { FLEET_MODULE_ID } from './ids'
export { runFleetDoor } from './door'
export type { FleetDoorResult } from './door'
