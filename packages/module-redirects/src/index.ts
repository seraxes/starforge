/**
 * @starforge/module-redirects — optional URL redirects engine.
 * Table schema stays in the host (`src/modules/redirects/schema.ts`).
 */
export {
  createRedirect,
  deleteRedirect,
  findRedirectByFromPath,
  findRedirectById,
  importRedirectsFromCsv,
  listRedirects,
  lookupEnabledRedirect,
  updateRedirect,
} from './store'
export type {
  CreateRedirectInput,
  ImportRedirectsResult,
  UpdateRedirectInput,
} from './store'
export {
  normalizeRedirectFromPath,
  normalizeRedirectToPath,
  resolveLocaleAwareRedirectPath,
  resolveRedirectDestination,
} from './paths'
export { REDIRECT_STATUS_CODES, isRedirectStatusCode } from './types'
export type {
  RedirectAdminActionState,
  RedirectLookupHit,
  RedirectRecord,
  RedirectStatusCode,
} from './types'
export { handleRedirectProxy } from './proxy'
export {
  default,
  dynamic,
  metadata,
} from './admin/RedirectsPage'
export { GET } from './routes/lookup-route'
