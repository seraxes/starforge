import createMiddleware from 'next-intl/middleware'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import {
  DEFAULT_LOCALE,
  LOCALES,
  pathnameWithoutLocale,
  stripLocalePrefix,
  withLocalePrefix,
} from '@/core/i18n'
import { redirectOnPublicOrigin } from '@/core/auth/base-url'
import { resolveSiteRoot, type SiteRootResolved } from '@/core/nav/root'
import { HOME_PAGE_KEY } from '@/core/page-settings/defaults'
import { getLocalizationSettings } from '@/core/localization/store'
import type { CspSources } from '@/core/security/csp'
import { getCachedFeatureCspSources } from '@/core/security/feature-sources-cached'
import { applySecurityHeaders } from '@/core/security/headers'
import {
  SITE_NOT_FOUND_PATH,
  SITE_OFFLINE_PATH,
  SITE_OFFLINE_RETRY_AFTER_SECONDS,
  getSiteChromeForOfflineGate,
  isOfflineExemptPath,
} from '@/core/site-chrome'
import { runProxyHooks } from '@/generated/module-registry.server'

/**
 * next-intl middleware using Localization admin enabled locales (P2).
 * Falls open to bootstrap `en`/`hu` when settings are unavailable.
 */
async function loadPublicLocales(): Promise<{
  locales: string[]
  defaultLocale: string
}> {
  let locales: string[] = [...LOCALES]
  let defaultLocale: string = DEFAULT_LOCALE
  try {
    const { registerPublicLocaleCodes } = await import('@/core/i18n/locales')
    const settings = await getLocalizationSettings()
    registerPublicLocaleCodes(settings.localeCatalog.map((e) => e.code))
    if (settings.localesEnabled.length > 0) {
      locales = [...settings.localesEnabled]
    }
    if (settings.defaultLocale) {
      defaultLocale = settings.defaultLocale
    }
  } catch {
    // fail open to bootstrap
  }
  return { locales, defaultLocale }
}

/** Reuse next-intl middleware when the enabled locale set has not changed. */
let cachedI18nHandler: {
  key: string
  handle: (request: NextRequest) => NextResponse
} | null = null

async function handleI18nRouting(request: NextRequest): Promise<NextResponse> {
  const { locales, defaultLocale } = await loadPublicLocales()
  const key = `${defaultLocale}\0${locales.join(',')}`
  if (!cachedI18nHandler || cachedI18nHandler.key !== key) {
    cachedI18nHandler = {
      key,
      // Dynamic locale list from Localization admin (wider than bootstrap routing types).
      handle: createMiddleware({
        locales,
        defaultLocale,
        localePrefix: 'always',
      } as never),
    }
  }
  return cachedI18nHandler.handle(request)
}

function finalize(response: NextResponse, cspSources?: CspSources | null): NextResponse {
  applySecurityHeaders(response.headers, { cspSources })
  return response
}

/**
 * Stamp public pathname for Server Components (outline / pageKey resolve).
 *
 * Important: when composing over next-intl’s `next()`, do **not** copy its
 * `x-middleware-override-headers` / `x-middleware-request-*` onto our response —
 * that wiped our pathname overrides and every page fell back to `/{locale}`
 * → preferred Default outline → Main `data-sf-container="full"`.
 */
function withPathnameHeader(
  request: NextRequest,
  pathname: string,
  base?: NextResponse,
  bareOverride?: string,
): NextResponse {
  const requestHeaders = new Headers(request.headers)

  // Keep next-intl request header mutations (locale, etc.), then add pathname.
  if (base) {
    const override = base.headers.get('x-middleware-override-headers')
    if (override) {
      for (const rawName of override.split(',')) {
        const name = rawName.trim()
        if (!name) continue
        const value = base.headers.get(`x-middleware-request-${name}`)
        if (value !== null) requestHeaders.set(name, value)
      }
    }
  }

  requestHeaders.set('x-sf-pathname', pathname)
  requestHeaders.set(
    'x-sf-pathname-bare',
    bareOverride ?? pathnameWithoutLocale(pathname),
  )
  // Email Manager / Forms (and consumers) open editors with ?embed=1 in a dialog —
  // stamp so the admin layout can omit the sidebar shell.
  if (request.nextUrl.searchParams.get('embed') === '1') {
    requestHeaders.set('x-sf-admin-embed', '1')
  }

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  })

  // Preserve next-intl cookies / link / rewrite — never clobber our request overrides.
  if (base) {
    base.cookies.getAll().forEach((cookie) => {
      response.cookies.set(cookie)
    })
    base.headers.forEach((value, key) => {
      const lower = key.toLowerCase()
      if (lower === 'set-cookie') return
      if (lower === 'x-middleware-override-headers') return
      if (lower.startsWith('x-middleware-request-')) return
      if (lower.startsWith('x-middleware-') || lower === 'link') {
        response.headers.set(key, value)
      }
    })
  }

  return response
}

/** Paths that stay outside `[locale]` (no next-intl negotiation). */
function isNonLocalizedPath(pathname: string): boolean {
  if (pathname.startsWith('/api')) return true
  if (pathname.startsWith('/admin')) return true
  if (pathname.startsWith('/cms')) return true
  if (pathname.startsWith('/_next')) return true
  if (pathname === SITE_OFFLINE_PATH || pathname.startsWith(`${SITE_OFFLINE_PATH}/`)) {
    return true
  }
  if (pathname === SITE_NOT_FOUND_PATH || pathname.startsWith(`${SITE_NOT_FOUND_PATH}/`)) {
    return true
  }
  if (pathname === '/robots.txt') return true
  if (pathname === '/sitemap.xml' || pathname.startsWith('/sitemap')) return true
  if (pathname === '/manifest.webmanifest') return true
  if (pathname === '/sw.js' || pathname.startsWith('/sw.js')) return true
  return false
}

/**
 * App Router data fetches (`rsc: 1`) must stay HTTP 200.
 * A 503 flight is not a valid RSC payload — Next hard-navigates (`location.assign`)
 * to the same URL, which 503s again, and the page reloads forever.
 * Full document loads still get 503 + Retry-After for crawlers.
 */
function isAppRouterFlight(request: NextRequest): boolean {
  const headers = request.headers
  if (headers.get('rsc') === '1') return true
  if (headers.get('next-router-prefetch')) return true
  if (headers.get('next-router-state-tree')) return true
  if (headers.get('next-hmr-refresh') === '1') return true
  // Flight fetches use Sec-Fetch-Dest: empty; document navigations use "document".
  return (headers.get('sec-fetch-dest') || '').toLowerCase() === 'empty'
}

/**
 * Site Chrome offline gate — process snapshot / uncached DB (no published-content cache).
 * Same for everyone (no admin bypass). `/admin`, auth, API stay open via exempt paths.
 */
async function maybeRewriteOffline(request: NextRequest): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl
  if (isOfflineExemptPath(pathname)) return null

  try {
    // Always DB — never the process snapshot (Turbopack may duplicate the store).
    const chrome = await getSiteChromeForOfflineGate()
    if (!chrome.offlineEnabled) return null

    const rewriteUrl = request.nextUrl.clone()
    rewriteUrl.pathname = SITE_OFFLINE_PATH
    rewriteUrl.search = ''
    const flight = isAppRouterFlight(request)
    const response = flight
      ? NextResponse.rewrite(rewriteUrl)
      : NextResponse.rewrite(rewriteUrl, { status: 503 })
    if (!flight) {
      response.headers.set('Retry-After', String(SITE_OFFLINE_RETRY_AFTER_SECONDS))
    }
    response.headers.set('Cache-Control', 'no-store')
    return response
  } catch {
    return null
  }
}

/**
 * Apply public policy (module proxy hooks → offline → pathname + CSP) onto a
 * next-intl response or a plain next() for non-localized routes.
 * Redirects run inside `runProxyHooks` (generated). Sitemap stays exempt there.
 */
async function finalizePublic(
  request: NextRequest,
  base?: NextResponse,
): Promise<NextResponse> {
  const redirected = await runProxyHooks(request)
  if (redirected) return redirected

  // Offline before CSP — never await published-content cache on the 503 path
  // (`revalidateTag({ expire: 0 })` can stall until process restart).
  const offline = await maybeRewriteOffline(request)
  if (offline) {
    return finalize(offline, {} as CspSources)
  }

  const cspSources = await getCachedFeatureCspSources().catch(() => ({} as CspSources))

  if (request.headers.get('x-sf-root-rewrite') === '1') {
    const stamped = request.headers.get('x-sf-pathname') || request.nextUrl.pathname
    const bare = request.headers.get('x-sf-pathname-bare') || undefined
    return finalize(withPathnameHeader(request, stamped, base, bare), cspSources)
  }

  const rootResponse = await maybeRewriteSiteRoot(request, base)
  if (rootResponse) return finalize(rootResponse, cspSources)

  return finalize(
    withPathnameHeader(request, request.nextUrl.pathname, base),
    cspSources,
  )
}

function normalizeBare(pathname: string): string {
  const path = pathname.split('?')[0]?.split('#')[0] || '/'
  if (path.length > 1 && path.endsWith('/')) return path.slice(0, -1)
  return path || '/'
}

function copyIntlResponse(response: NextResponse, base?: NextResponse) {
  if (!base) return
  base.cookies.getAll().forEach((cookie) => {
    response.cookies.set(cookie)
  })
}

/**
 * One nav item owns `/{locale}`.
 * A module or internal path is rewritten so the browser URL stays `/{locale}`.
 * The target’s own path redirects to `/{locale}`.
 * Unset root keeps slug `home` at `/{locale}` and redirects `/{locale}/home` there.
 */
async function maybeRewriteSiteRoot(
  request: NextRequest,
  base?: NextResponse,
): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl
  if (isNonLocalizedPath(pathname)) return null
  if (request.headers.get('x-sf-root-rewrite') === '1') return null

  let root: SiteRootResolved | null = null
  try {
    root = await resolveSiteRoot()
  } catch {
    return null
  }

  const stripped = stripLocalePrefix(pathname)
  if (!stripped.locale) return null
  const bare = normalizeBare(stripped.pathname)
  const locale = stripped.locale

  const ownPath = !root
    ? `/${HOME_PAGE_KEY}`
    : root.kind === 'page'
      ? `/${root.slug}`
      : root.href

  if (ownPath !== '/' && bare === ownPath) {
    const url = request.nextUrl.clone()
    url.pathname = withLocalePrefix('/', locale)
    const response = NextResponse.redirect(url, 308)
    copyIntlResponse(response, base)
    return response
  }

  if (bare === '/' && root?.kind === 'path') {
    const rewriteUrl = request.nextUrl.clone()
    rewriteUrl.pathname = withLocalePrefix(root.href, locale)
    const requestHeaders = new Headers(request.headers)
    if (base) {
      const override = base.headers.get('x-middleware-override-headers')
      if (override) {
        for (const rawName of override.split(',')) {
          const name = rawName.trim()
          if (!name) continue
          const value = base.headers.get(`x-middleware-request-${name}`)
          if (value !== null) requestHeaders.set(name, value)
        }
      }
    }
    const publicPath = withLocalePrefix('/', locale)
    requestHeaders.set('x-sf-root-rewrite', '1')
    requestHeaders.set('x-sf-pathname', publicPath)
    requestHeaders.set('x-sf-pathname-bare', root.href)
    const response = NextResponse.rewrite(rewriteUrl, {
      request: { headers: requestHeaders },
    })
    copyIntlResponse(response, base)
    return response
  }

  return null
}

/**
 * Next.js 16 Node `proxy` (replaces deprecated Edge `middleware`).
 *
 * Order: legacy `/cms` → `/admin` → skip locale for admin/api → next-intl locale negotiation
 * early on public paths → module proxy hooks → offline 503 → pathname header + feature CSP.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // Former Payload admin. Bookmarks land on Core admin. No second login.
  if (pathname === '/cms' || pathname.startsWith('/cms/')) {
    return finalize(NextResponse.redirect(redirectOnPublicOrigin('/admin', request.url)))
  }

  if (isNonLocalizedPath(pathname)) {
    if (pathname.startsWith('/api')) {
      return finalize(NextResponse.next())
    }
    return finalizePublic(request)
  }

  // Locale negotiation early (prefix always: `/` → `/en`, etc.).
  // Enabled locales come from Localization admin (catalog + enable list).
  const i18nResponse = await handleI18nRouting(request)
  if (i18nResponse.headers.get('location')) {
    // Redirect/rewrite from next-intl — apply security headers and return.
    return finalize(i18nResponse)
  }

  return finalizePublic(request, i18nResponse)
}

export const config = {
  matcher: [
    // Skip static assets + Serwist SW (product:pwa) so workers register without locale rewrite.
    '/((?!_next/static|_next/image|favicon.ico|sw\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
