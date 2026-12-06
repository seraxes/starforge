/**
 * @starforge/module-pwa — optional Progressive Web App (manifest + SW register).
 * Serwist build stays in the host (`next.config.ts`, `src/sw.ts`).
 * Media stays in the core tree; this pack reaches it through `@/modules/media/api`.
 */
export { normalizePwaModuleSettings } from './normalize'
export { loadPwaModuleSettings, savePwaModuleSettings } from './settings'
export {
  buildWebAppManifest,
  loadPwaThemeColor,
} from './build-webmanifest'
export type { WebAppManifestDoc, WebAppManifestIcon } from './build-webmanifest'
export {
  DEFAULT_PWA_MODULE_SETTINGS,
  PWA_DISPLAY_MODES,
} from './types'
export type {
  PwaAdminActionState,
  PwaDisplayMode,
  PwaModuleSettings,
} from './types'
export { savePwaSettingsAction } from './actions'
export {
  default,
  metadata,
} from './admin/PwaSettingsPage'
export { default as PwaHead } from './public/PwaHead'
export { default as PwaRegister } from './public/PwaRegister'
export { PwaRegisterClient } from './public/PwaRegisterClient'
export { GET, dynamic } from './routes/webmanifest-route'
