/**
 * @seraxes/module-support — optional Support pack.
 * Schema stays in the host (`src/modules/support/schema.ts`).
 * Forms and Email Manager stay their public doors. Fleet is an optional
 * edge via `loadModuleDoor('fleet-api')` only. No getMailer().
 */

export { SUPPORT_MODULE_ID } from './ids'
export { runSupportDoor } from './door'
export type { SupportDoorResult } from './door'
