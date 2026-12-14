import { headers } from 'next/headers'
import { getRequestConfig } from 'next-intl/server'

import { loadMergedMessages } from './load-messages'
import { localeForPublicRequest } from './request-locale'

/**
 * next-intl request config — Core catalogs + enabled module namespaces (P3).
 * Plugin path: `./src/core/i18n/request.ts` (see next.config.ts).
 * Unknown / admin-added locales fall back to the default message pack for Core;
 * modules fall back per-loader inside `loadMergedMessages`.
 * A registered prefix on `x-sf-pathname` wins over the intl header so `/hu/…`
 * loads the Hungarian catalog when that header stayed on `en`.
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale
  let pathname: string | null = null
  try {
    const headerList = await headers()
    const stamped = headerList.get('x-sf-pathname')
    pathname = stamped && stamped.trim() ? stamped.trim() : null
  } catch {
    pathname = null
  }
  const locale = localeForPublicRequest({
    requested: typeof requested === 'string' ? requested : null,
    pathname,
  })

  return {
    locale,
    messages: await loadMergedMessages(locale),
  }
})
