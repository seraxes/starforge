/**
 * @seraxes/module-resources — optional Resources pack.
 * Schema stays in the host (`src/modules/resources/schema.ts`).
 * Fleet stays `loadModuleDoor('fleet-api')` for `listStations`.
 * Documents stays `loadModuleDoor('documents-api-server')` for
 * `renderDocumentTemplate`. No Fleet or Documents store import.
 */

export { RESOURCES_MODULE_ID } from './ids'
export { runResourcesDoor } from './door'
export type { ResourcesDoorResult } from './door'
