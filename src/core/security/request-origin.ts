/**
 * Public origin for redirects behind nginx / a reverse proxy.
 *
 * Next's `Request.url` uses the listen address (`http://127.0.0.1:3000` or
 * `http://localhost:3000`), not the browser Host. Building
 * `new URL(path, req.url)` then sends Local-disk media redirects to localhost
 * while S3 absolute URLs still work. Read Host / forwarded headers instead.
 *
 * `STARFORGE_TRUSTED_PROXY_HOPS` ≥ 1 → prefer `x-forwarded-host` +
 * `x-forwarded-proto` (same gate as `clientIp`). Otherwise use `Host` and the
 * request URL scheme so LAN / tunnel hosts stay on the browser origin (CSP).
 */

import { trustedProxyHops } from './client-ip'

type EnvLike = Record<string, string | undefined>

function firstHeaderValue(headers: Headers, name: string): string {
  const raw = headers.get(name)
  if (!raw) return ''
  return raw.split(',')[0]?.trim() || ''
}

function schemeFromRequestUrl(requestUrl: string): 'http' | 'https' {
  try {
    const protocol = new URL(requestUrl).protocol
    if (protocol === 'https:') return 'https'
  } catch {
    // Fall through to http.
  }
  return 'http'
}

/**
 * Origin (scheme + host, no path) for site-relative redirect targets.
 */
export function requestPublicOrigin(
  req: Pick<Request, 'url' | 'headers'>,
  env: EnvLike = process.env,
): string {
  const hops = trustedProxyHops(env)
  const forwardedHost = hops >= 1 ? firstHeaderValue(req.headers, 'x-forwarded-host') : ''
  const host = forwardedHost || firstHeaderValue(req.headers, 'host')
  if (!host) {
    return new URL(req.url).origin
  }

  const forwardedProto = hops >= 1 ? firstHeaderValue(req.headers, 'x-forwarded-proto') : ''
  const scheme =
    forwardedProto === 'http' || forwardedProto === 'https'
      ? forwardedProto
      : schemeFromRequestUrl(req.url)

  return `${scheme}://${host}`
}

/** Absolute URL for a site-relative path on the request's public origin. */
export function requestPublicUrl(
  req: Pick<Request, 'url' | 'headers'>,
  path: string,
  env: EnvLike = process.env,
): URL {
  const normalized = path.startsWith('/') ? path : `/${path}`
  return new URL(normalized, `${requestPublicOrigin(req, env)}/`)
}
