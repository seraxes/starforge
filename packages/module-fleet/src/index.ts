/**
 * @seraxes/module-fleet — optional Fleet pack.
 * Schema stays in the host (`src/modules/fleet/schema.ts`). Media stays
 * behind its public door. Onboarding is an optional edge via
 * `loadModuleDoor('onboarding-api-server')` only.
 */

export { FLEET_MODULE_ID } from './ids'
export { runFleetDoor } from './door'
export type { FleetDoorResult } from './door'
