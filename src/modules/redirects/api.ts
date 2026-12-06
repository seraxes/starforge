/**
 * product:redirects public door.
 *
 * Server callers that may import this pack (the lookup route, and modules
 * listed in `requires`) use this file. Core and `src/proxy.ts` do not —
 * they run the generated `runProxyHooks` chain.
 *
 * Implementation lives in `@starforge/module-redirects`.
 */
import 'server-only'

export {
  createRedirect,
  deleteRedirect,
  findRedirectByFromPath,
  findRedirectById,
  importRedirectsFromCsv,
  listRedirects,
  lookupEnabledRedirect,
  updateRedirect,
  normalizeRedirectFromPath,
  normalizeRedirectToPath,
  resolveLocaleAwareRedirectPath,
  resolveRedirectDestination,
  REDIRECT_STATUS_CODES,
  isRedirectStatusCode,
} from '@starforge/module-redirects'
export type {
  CreateRedirectInput,
  ImportRedirectsResult,
  UpdateRedirectInput,
  RedirectLookupHit,
  RedirectRecord,
  RedirectStatusCode,
} from '@starforge/module-redirects'
